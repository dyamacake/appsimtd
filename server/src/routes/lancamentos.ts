import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, desc, eq, lte, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { aplicacoes, carteiras, corretoras, precosTd, resgates, titulos } from '../db/schema.js';
import { registrarAuditoria } from '../auth/auditoria.js';
import { temPermissao } from '../auth/permissoes.js';
import type { UsuarioSessao } from '../auth/sessao.js';
import { exigirPermissao, podeAcessarCarteira } from '../plugins/autenticacao.js';
import { ajustarItem, ErroResgate, planejarResgate, somar, type Lote } from '../calculos/resgate.js';
import { D } from '../calculos/tributos.js';
import { idParam } from './util.js';
import { data, dec, erro, filtroCarteiras, hojeSP, id, linhas, validarContexto } from './comum.js';

const esquemaAplicacao = z.object({
  carteiraId: id, corretoraId: id, tituloId: id, dataAplicacao: data,
  quantidade: dec(8, 'Quantidade inválida (use até 8 casas decimais).'),
  valorAplicado: dec(2, 'Valor aplicado inválido (use até 2 casas decimais).'),
  taxaContratada: dec(4, 'Taxa inválida.', true).nullish(),
});

export const esquemaResgate = z.object({
  carteiraId: id, corretoraId: id, tituloId: id, dataResgate: data,
  modo: z.enum(['valor', 'quantidade']),
  valor: dec(2, 'Valor inválido (use até 2 casas decimais).', true).optional(),
  quantidade: dec(8, 'Quantidade inválida (use até 8 casas decimais).').optional(),
  pu: dec(8, 'PU inválido.').optional(),
  ajustes: z.array(z.object({
    aplicacaoId: id,
    ir: dec(2, 'IR inválido.', true).optional(),
    iof: dec(2, 'IOF inválido.', true).optional(),
    taxaCustodia: dec(2, 'Taxa de custódia inválida.', true).optional(),
  })).default([]),
});

type Executor = Pick<typeof db, 'execute'>;
/** Lotes com saldo, do mais antigo ao mais novo. Com `travar`, bloqueia as linhas até o fim da transação. */
async function lotesDisponiveis(ex: Executor, c: { carteiraId: number; corretoraId: number; tituloId: number }, ate: string, travar: boolean) {
  const r = await ex.execute(sql`
    select a.id, date_format(a.data_aplicacao, '%Y-%m-%d') as dataAplicacao, a.quantidade, a.valor_aplicado as valorAplicado,
      a.quantidade - coalesce((select sum(r.quantidade) from resgates r where r.aplicacao_id = a.id and r.status = 'ATIVA'), 0) as saldo,
      coalesce((select sum(r.custo_aplicado) from resgates r where r.aplicacao_id = a.id and r.status = 'ATIVA'), 0) as custoBaixado
    from aplicacoes a
    where a.carteira_id = ${c.carteiraId} and a.corretora_id = ${c.corretoraId} and a.titulo_id = ${c.tituloId}
      and a.status = 'ATIVA' and a.data_aplicacao <= ${ate}
    having saldo > 0
    order by a.data_aplicacao, a.id ${travar ? sql`for update` : sql``}`);
  return linhas<Lote>(r).map((l) => ({ ...l, quantidade: String(l.quantidade), valorAplicado: String(l.valorAplicado), saldo: String(l.saldo), custoBaixado: String(l.custoBaixado) }));
}

/** PU de resgate: o informado, ou o PU de venda (investidor revende ao Tesouro) mais recente até a data. */
async function resolverPu(tituloId: number, dataResgate: string, informado?: string) {
  const [p] = await db.select().from(precosTd)
    .where(and(eq(precosTd.tituloId, tituloId), lte(precosTd.dataBase, dataResgate))).orderBy(desc(precosTd.dataBase)).limit(1);
  if (informado) return { pu: informado, origem: 'informado' as const, dataBase: p?.dataBase ?? null };
  const dias = p ? Math.round((Date.parse(dataResgate) - Date.parse(p.dataBase)) / 86_400_000) : null;
  if (!p?.puVenda || dias === null || dias > 7)
    throw new ErroResgate('Não há PU do Tesouro para esta data. Informe o PU de resgate (conforme seu extrato) ou atualize os dados de mercado.');
  return { pu: p.puVenda, origem: 'tesouro' as const, dataBase: p.dataBase };
}

export async function montarPlanoResgate(c: z.infer<typeof esquemaResgate>, ex: Executor, travar: boolean) {
  if (c.dataResgate > hojeSP()) throw new ErroResgate('A data do resgate não pode ser futura.');
  const lotes = await lotesDisponiveis(ex, c, c.dataResgate, travar);
  if (!lotes.length) throw new ErroResgate('Não há saldo disponível para resgate nesta data.');
  const pu = await resolverPu(c.tituloId, c.dataResgate, c.pu);
  const plano = planejarResgate(lotes, { dataResgate: c.dataResgate, pu: pu.pu, modo: c.modo, valor: c.valor, quantidade: c.quantidade });
  const itens = plano.itens.map((i) => {
    const aj = c.ajustes.find((a) => a.aplicacaoId === i.aplicacaoId);
    return aj ? ajustarItem(i, aj) : i;
  });
  const neg = itens.find((i) => D(i.valorLiquido).lt(0));
  if (neg) throw new ErroResgate('Os valores de IR, IOF e custódia deixam o valor líquido negativo.');
  return { pu, itens, totais: somar(itens), saldoTotal: plano.saldoTotal, valorMaximo: plano.valorMaximo };
}

export async function rotasLancamentos(app: FastifyInstance) {
  const ler = { preHandler: exigirPermissao('dados:ler') };
  const criar = { preHandler: exigirPermissao('lancamentos:criar') };

  /** Sugestão de taxa/PU do Tesouro para o título na data (último dia com dados até a data). */
  app.get('/precos/sugestao', ler, async (req, reply) => {
    const q = z.object({ tituloId: z.coerce.number().int().positive(), data }).safeParse(req.query);
    if (!q.success) return erro(reply, 400, 'Parâmetros inválidos.');
    const [p] = await db.select().from(precosTd)
      .where(and(eq(precosTd.tituloId, q.data.tituloId), lte(precosTd.dataBase, q.data.data))).orderBy(desc(precosTd.dataBase)).limit(1);
    return p ?? null;
  });

  /** Posições abertas (saldo > 0) por carteira × corretora × título. */
  app.get('/posicoes', ler, async (req) => {
    const f = filtroCarteiras(req.usuario!, sql`a.carteira_id`);
    const r = await db.execute(sql`
      select a.carteira_id as carteiraId, c.nome as carteira, a.corretora_id as corretoraId, co.nome as corretora,
             a.titulo_id as tituloId, t.nome_tesouro as titulo, date_format(t.vencimento, '%Y-%m-%d') as vencimento, t.paga_juros_semestrais as pagaJurosSemestrais,
             sum(a.quantidade - coalesce(r.q, 0)) as saldo, count(*) as lotes
      from aplicacoes a
      join carteiras c on c.id = a.carteira_id join corretoras co on co.id = a.corretora_id join titulos t on t.id = a.titulo_id
      left join (select aplicacao_id, sum(quantidade) as q from resgates where status = 'ATIVA' group by aplicacao_id) r on r.aplicacao_id = a.id
      where a.status = 'ATIVA' ${f ? sql`and ${f}` : sql``}
      group by a.carteira_id, a.corretora_id, a.titulo_id, c.nome, co.nome, t.nome_tesouro, t.vencimento, t.paga_juros_semestrais
      having saldo > 0
      order by c.nome, co.nome, t.vencimento`);
    return linhas(r);
  });

  // ───────────── Aplicações ─────────────

  app.get('/aplicacoes', ler, async (req) => {
    const q = z.object({ carteiraId: z.coerce.number().int().optional(), corretoraId: z.coerce.number().int().optional(), situacao: z.enum(['ativas', 'todas']).default('ativas') }).parse(req.query);
    return listarAplicacoes(req.usuario!, q);

  });

  app.post('/aplicacoes', criar, async (req, reply) => {
    const c = esquemaAplicacao.safeParse(req.body);
    if (!c.success) return erro(reply, 400, c.error.issues[0]?.message ?? 'Dados inválidos.');
    const u = req.usuario!;
    const msg = await validarContexto(c.data, u);
    if (msg) return erro(reply, 400, msg);
    if (c.data.dataAplicacao > hojeSP()) return erro(reply, 400, 'A data da aplicação não pode ser futura.');
    const [tit] = await db.select().from(titulos).where(eq(titulos.id, c.data.tituloId)).limit(1);
    if (tit && c.data.dataAplicacao > tit.vencimento) return erro(reply, 400, 'A data da aplicação é posterior ao vencimento do título.');

    const pu = D(c.data.valorAplicado).div(c.data.quantidade).toDecimalPlaces(8).toFixed(8);
    const [r] = await db.insert(aplicacoes).values({
      carteiraId: c.data.carteiraId, corretoraId: c.data.corretoraId, tituloId: c.data.tituloId,
      dataAplicacao: c.data.dataAplicacao, quantidade: c.data.quantidade, puCompra: pu,
      valorAplicado: c.data.valorAplicado, taxaContratada: c.data.taxaContratada ?? null, criadoPor: u.id,
    });
    await registrarAuditoria({ usuarioId: u.id, acao: 'CRIAR', entidade: 'aplicacoes', entidadeId: r.insertId, depois: { ...c.data, puCompra: pu } });
    return reply.code(201).send({ id: r.insertId });
  });

  app.post('/aplicacoes/:id/cancelar', criar, async (req, reply) => {
    const aid = idParam((req.params as { id: string }).id);
    const c = z.object({ motivo: z.string().trim().min(3, 'Informe o motivo do cancelamento.').max(255) }).safeParse(req.body);
    if (!aid || !c.success) return erro(reply, 400, c.success ? 'Aplicação inválida.' : (c.error.issues[0]?.message ?? 'Dados inválidos.'));
    const u = req.usuario!;
    const [a] = await db.select().from(aplicacoes).where(eq(aplicacoes.id, aid)).limit(1);
    if (!a || !podeAcessarCarteira(u, a.carteiraId)) return erro(reply, 404, 'Aplicação não encontrada.');
    if (a.status === 'CANCELADA') return erro(reply, 409, 'A aplicação já está cancelada.');
    const pode = temPermissao(u.perfil, 'lancamentos:editar_todos') || (temPermissao(u.perfil, 'lancamentos:editar_proprios') && a.criadoPor === u.id);
    if (!pode) return erro(reply, 403, 'Você só pode cancelar lançamentos criados por você.');
    const [{ n } = { n: 0 }] = (await db.select({ n: sql<number>`count(*)` }).from(resgates).where(and(eq(resgates.aplicacaoId, aid), eq(resgates.status, 'ATIVA'))));
    if (Number(n) > 0) return erro(reply, 409, 'Esta aplicação tem resgates ativos. Cancele os resgates antes.');
    await db.update(aplicacoes).set({ status: 'CANCELADA', motivoCancelamento: c.data.motivo }).where(eq(aplicacoes.id, aid));
    await registrarAuditoria({ usuarioId: u.id, acao: 'CANCELAR', entidade: 'aplicacoes', entidadeId: aid, antes: { status: a.status }, depois: { status: 'CANCELADA', motivo: c.data.motivo } });
    return { ok: true };
  });

  // ───────────── Resgates ─────────────

  app.get('/resgates', ler, async (req) => {
    const q = z.object({ carteiraId: z.coerce.number().int().optional(), corretoraId: z.coerce.number().int().optional(), situacao: z.enum(['ativos', 'todos']).default('ativos') }).parse(req.query);
    return listarResgates(req.usuario!, q);

  });

  app.post('/resgates/simular', criar, async (req, reply) => {
    const c = esquemaResgate.safeParse(req.body);
    if (!c.success) return erro(reply, 400, c.error.issues[0]?.message ?? 'Dados inválidos.');
    const msg = await validarContexto(c.data, req.usuario!);
    if (msg) return erro(reply, 400, msg);
    try { return await montarPlanoResgate(c.data, db, false); }
    catch (e) { if (e instanceof ErroResgate) return erro(reply, 400, e.message); throw e; }
  });

  app.post('/resgates', criar, async (req, reply) => {
    const c = esquemaResgate.safeParse(req.body);
    if (!c.success) return erro(reply, 400, c.error.issues[0]?.message ?? 'Dados inválidos.');
    const u = req.usuario!;
    const msg = await validarContexto(c.data, u);
    if (msg) return erro(reply, 400, msg);
    try {
      const operacaoId = randomUUID();
      const plano = await db.transaction(async (tx) => {
        const p = await montarPlanoResgate(c.data, tx, true); // trava os lotes: dois resgates simultâneos não consomem o mesmo saldo
        await tx.insert(resgates).values(p.itens.map((i) => ({
          operacaoId, aplicacaoId: i.aplicacaoId, dataResgate: c.data.dataResgate, quantidade: i.quantidade, puResgate: p.pu.pu,
          valorBruto: i.valorBruto, custoAplicado: i.custoAplicado, ir: i.ir, iof: i.iof, taxaCustodia: i.taxaCustodia,
          valorLiquido: i.valorLiquido, criadoPor: u.id,
        })));
        return p;
      });
      await registrarAuditoria({ usuarioId: u.id, acao: 'CRIAR', entidade: 'resgates', entidadeId: operacaoId, depois: { entrada: c.data, totais: plano.totais, lotes: plano.itens.length } });
      return reply.code(201).send({ operacaoId, totais: plano.totais, lotes: plano.itens.length });
    } catch (e) {
      if (e instanceof ErroResgate) return erro(reply, 400, e.message);
      throw e;
    }
  });

  app.post('/resgates/operacoes/:operacaoId/cancelar', criar, async (req, reply) => {
    const op = (req.params as { operacaoId: string }).operacaoId;
    const c = z.object({ motivo: z.string().trim().min(3, 'Informe o motivo do cancelamento.').max(255) }).safeParse(req.body);
    if (!c.success) return erro(reply, 400, c.error.issues[0]?.message ?? 'Dados inválidos.');
    const u = req.usuario!;
    const rows = await db.select({ id: resgates.id, status: resgates.status, criadoPor: resgates.criadoPor, carteiraId: aplicacoes.carteiraId })
      .from(resgates).innerJoin(aplicacoes, eq(aplicacoes.id, resgates.aplicacaoId)).where(eq(resgates.operacaoId, op));
    if (!rows.length || !rows.every((r) => podeAcessarCarteira(u, r.carteiraId))) return erro(reply, 404, 'Resgate não encontrado.');
    const ativos = rows.filter((r) => r.status === 'ATIVA');
    if (!ativos.length) return erro(reply, 409, 'O resgate já está cancelado.');
    const pode = temPermissao(u.perfil, 'lancamentos:editar_todos') || (temPermissao(u.perfil, 'lancamentos:editar_proprios') && ativos.every((r) => r.criadoPor === u.id));
    if (!pode) return erro(reply, 403, 'Você só pode cancelar lançamentos criados por você.');
    await db.update(resgates).set({ status: 'CANCELADA', motivoCancelamento: c.data.motivo }).where(and(eq(resgates.operacaoId, op), eq(resgates.status, 'ATIVA')));
    await registrarAuditoria({ usuarioId: u.id, acao: 'CANCELAR', entidade: 'resgates', entidadeId: op, depois: { motivo: c.data.motivo, lotes: ativos.length } });
    return { ok: true };
  });
}

export async function listarAplicacoes(u: UsuarioSessao, q: { carteiraId?: number; corretoraId?: number; situacao: 'ativas' | 'todas' }) {
    const f = filtroCarteiras(u, sql`a.carteira_id`);
    const r = await db.execute(sql`
      select a.id, a.carteira_id as carteiraId, c.nome as carteira, a.corretora_id as corretoraId, co.nome as corretora,
             a.titulo_id as tituloId, t.nome_tesouro as titulo, date_format(t.vencimento, '%Y-%m-%d') as vencimento,
             t.indexador, t.paga_juros_semestrais as pagaJurosSemestrais,
             date_format(a.data_aplicacao, '%Y-%m-%d') as dataAplicacao, a.quantidade, a.pu_compra as puCompra,
             a.valor_aplicado as valorAplicado, a.taxa_contratada as taxaContratada, a.status, a.motivo_cancelamento as motivoCancelamento,
             a.criado_por as criadoPor, u.nome as criadoPorNome,
             a.quantidade - coalesce((select sum(r.quantidade) from resgates r where r.aplicacao_id = a.id and r.status = 'ATIVA'), 0) as saldoQuantidade
      from aplicacoes a
      join carteiras c on c.id = a.carteira_id join corretoras co on co.id = a.corretora_id
      join titulos t on t.id = a.titulo_id join usuarios u on u.id = a.criado_por
      where 1 = 1 ${f ? sql`and ${f}` : sql``}
        ${q.carteiraId ? sql`and a.carteira_id = ${q.carteiraId}` : sql``}
        ${q.corretoraId ? sql`and a.corretora_id = ${q.corretoraId}` : sql``}
        ${q.situacao === 'ativas' ? sql`and a.status = 'ATIVA'` : sql``}
      order by a.data_aplicacao desc, a.id desc`);
    return linhas(r);
}

export async function listarResgates(u: UsuarioSessao, q: { carteiraId?: number; corretoraId?: number; situacao: 'ativos' | 'todos' }) {
    const f = filtroCarteiras(u, sql`a.carteira_id`);
    const r = await db.execute(sql`
      select r.id, r.operacao_id as operacaoId, date_format(r.data_resgate, '%Y-%m-%d') as dataResgate,
             a.carteira_id as carteiraId, c.nome as carteira, co.nome as corretora, t.nome_tesouro as titulo,
             date_format(t.vencimento, '%Y-%m-%d') as vencimento, date_format(a.data_aplicacao, '%Y-%m-%d') as dataAplicacao,
             r.quantidade, r.pu_resgate as puResgate, r.valor_bruto as valorBruto, r.custo_aplicado as custoAplicado,
             r.valor_bruto - r.custo_aplicado as rendimento, r.iof, r.ir, r.taxa_custodia as taxaCustodia, r.valor_liquido as valorLiquido,
             r.status, r.motivo_cancelamento as motivoCancelamento, r.criado_por as criadoPor, u.nome as criadoPorNome
      from resgates r
      join aplicacoes a on a.id = r.aplicacao_id join carteiras c on c.id = a.carteira_id join corretoras co on co.id = a.corretora_id
      join titulos t on t.id = a.titulo_id join usuarios u on u.id = r.criado_por
      where 1 = 1 ${f ? sql`and ${f}` : sql``}
        ${q.carteiraId ? sql`and a.carteira_id = ${q.carteiraId}` : sql``}
        ${q.corretoraId ? sql`and a.corretora_id = ${q.corretoraId}` : sql``}
        ${q.situacao === 'ativos' ? sql`and r.status = 'ATIVA'` : sql``}
      order by r.data_resgate desc, r.operacao_id, a.data_aplicacao, r.id`);
    return linhas(r);
}

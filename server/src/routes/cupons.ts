import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { aplicacoes, cupons, titulos } from '../db/schema.js';
import { registrarAuditoria } from '../auth/auditoria.js';
import { temPermissao } from '../auth/permissoes.js';
import { exigirPermissao, podeAcessarCarteira } from '../plugins/autenticacao.js';
import type { UsuarioSessao } from '../auth/sessao.js';
import { ajustarCupom, ErroCupom, planejarCupom, somarCupom, type LoteCupom } from '../calculos/cupom.js';
import { D } from '../calculos/tributos.js';
import { data, dec, erro, filtroCarteiras, hojeSP, id, linhas, validarContexto } from './comum.js';

export const esquema = z.object({
  carteiraId: id, corretoraId: id, tituloId: id, dataPagamento: data,
  valorBruto: dec(2, 'Valor bruto inválido (use até 2 casas decimais).'),
  ajustes: z.array(z.object({
    aplicacaoId: id,
    iof: dec(2, 'IOF inválido.', true).optional(),
    ir: dec(2, 'IR inválido.', true).optional(),
  })).default([]),
});

export async function montarPlanoCupom(c: z.infer<typeof esquema>, ex: Pick<typeof db, 'select' | 'execute'> = db) {
  if (c.dataPagamento > hojeSP()) throw new ErroCupom('A data do pagamento não pode ser futura.');
  const [tit] = await ex.select().from(titulos).where(eq(titulos.id, c.tituloId)).limit(1);
  if (!tit?.pagaJurosSemestrais) throw new ErroCupom('Este título não paga juros semestrais.');
  const r = await ex.execute(sql`
    select a.id, date_format(a.data_aplicacao, '%Y-%m-%d') as dataAplicacao,
      a.quantidade - coalesce((select sum(r.quantidade) from resgates r where r.aplicacao_id = a.id and r.status = 'ATIVA' and r.data_resgate <= ${c.dataPagamento}), 0) as qtdNaData
    from aplicacoes a
    where a.carteira_id = ${c.carteiraId} and a.corretora_id = ${c.corretoraId} and a.titulo_id = ${c.tituloId}
      and a.status = 'ATIVA' and a.data_aplicacao <= ${c.dataPagamento}
    having qtdNaData > 0 order by a.data_aplicacao, a.id`);
  const lotes = linhas<LoteCupom>(r).map((l) => ({ ...l, qtdNaData: String(l.qtdNaData) }));
  const plano = planejarCupom(lotes, c.dataPagamento, c.valorBruto);
  const itens = plano.itens.map((i) => { const aj = c.ajustes.find((a) => a.aplicacaoId === i.aplicacaoId); return aj ? ajustarCupom(i, aj) : i; });
  if (itens.some((i) => D(i.valorLiquido).lt(0))) throw new ErroCupom('IOF e IR deixam o valor líquido negativo.');
  return { itens, totais: somarCupom(itens) };
}

export async function rotasCupons(app: FastifyInstance) {
  const ler = { preHandler: exigirPermissao('dados:ler') };
  const criar = { preHandler: exigirPermissao('lancamentos:criar') };

  app.get('/cupons', ler, async (req) => {
    const q = z.object({ carteiraId: z.coerce.number().int().optional(), corretoraId: z.coerce.number().int().optional(), situacao: z.enum(['ativos', 'todos']).default('ativos') }).parse(req.query);
    return listarCupons(req.usuario!, q);

  });

  app.post('/cupons/simular', criar, async (req, reply) => {
    const c = esquema.safeParse(req.body);
    if (!c.success) return erro(reply, 400, c.error.issues[0]?.message ?? 'Dados inválidos.');
    const msg = await validarContexto(c.data, req.usuario!);
    if (msg) return erro(reply, 400, msg);
    try { return await montarPlanoCupom(c.data); }
    catch (e) { if (e instanceof ErroCupom) return erro(reply, 400, e.message); throw e; }
  });

  app.post('/cupons', criar, async (req, reply) => {
    const c = esquema.safeParse(req.body);
    if (!c.success) return erro(reply, 400, c.error.issues[0]?.message ?? 'Dados inválidos.');
    const u = req.usuario!;
    const msg = await validarContexto(c.data, u);
    if (msg) return erro(reply, 400, msg);
    try {
      const plano = await montarPlanoCupom(c.data);
      const ids = plano.itens.map((i) => i.aplicacaoId);
      const dup = await db.select({ id: cupons.id }).from(cupons)
        .where(and(eq(cupons.dataPagamento, c.data.dataPagamento), eq(cupons.status, 'ATIVA'), sql`${cupons.aplicacaoId} in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`)).limit(1);
      if (dup.length) return erro(reply, 409, 'Já há juros registrados nesta data para este ativo. Cancele o lançamento anterior antes de lançar de novo.');
      const operacaoId = randomUUID();
      await db.insert(cupons).values(plano.itens.map((i) => ({
        operacaoId, aplicacaoId: i.aplicacaoId, dataPagamento: c.data.dataPagamento, quantidade: i.quantidade,
        valorBruto: i.valorBruto, iof: i.iof, ir: i.ir, valorLiquido: i.valorLiquido, criadoPor: u.id,
      })));
      await registrarAuditoria({ usuarioId: u.id, acao: 'CRIAR', entidade: 'cupons', entidadeId: operacaoId, depois: { entrada: c.data, totais: plano.totais } });
      return reply.code(201).send({ operacaoId, totais: plano.totais, lotes: plano.itens.length });
    } catch (e) {
      if (e instanceof ErroCupom) return erro(reply, 400, e.message);
      throw e;
    }
  });

  app.post('/cupons/operacoes/:operacaoId/cancelar', criar, async (req, reply) => {
    const op = (req.params as { operacaoId: string }).operacaoId;
    const c = z.object({ motivo: z.string().trim().min(3, 'Informe o motivo do cancelamento.').max(255) }).safeParse(req.body);
    if (!c.success) return erro(reply, 400, c.error.issues[0]?.message ?? 'Dados inválidos.');
    const u = req.usuario!;
    const rows = await db.select({ status: cupons.status, criadoPor: cupons.criadoPor, carteiraId: aplicacoes.carteiraId })
      .from(cupons).innerJoin(aplicacoes, eq(aplicacoes.id, cupons.aplicacaoId)).where(eq(cupons.operacaoId, op));
    if (!rows.length || !rows.every((r) => podeAcessarCarteira(u, r.carteiraId))) return erro(reply, 404, 'Lançamento não encontrado.');
    const ativos = rows.filter((r) => r.status === 'ATIVA');
    if (!ativos.length) return erro(reply, 409, 'O lançamento já está cancelado.');
    const pode = temPermissao(u.perfil, 'lancamentos:editar_todos') || (temPermissao(u.perfil, 'lancamentos:editar_proprios') && ativos.every((r) => r.criadoPor === u.id));
    if (!pode) return erro(reply, 403, 'Você só pode cancelar lançamentos criados por você.');
    await db.update(cupons).set({ status: 'CANCELADA', motivoCancelamento: c.data.motivo }).where(and(eq(cupons.operacaoId, op), eq(cupons.status, 'ATIVA')));
    await registrarAuditoria({ usuarioId: u.id, acao: 'CANCELAR', entidade: 'cupons', entidadeId: op, depois: { motivo: c.data.motivo } });
    return { ok: true };
  });
}

export async function listarCupons(u: UsuarioSessao, q: { carteiraId?: number; corretoraId?: number; situacao: 'ativos' | 'todos' }) {
    const f = filtroCarteiras(u, sql`a.carteira_id`);
    const r = await db.execute(sql`
      select cp.id, cp.operacao_id as operacaoId, date_format(cp.data_pagamento, '%Y-%m-%d') as dataPagamento,
             a.carteira_id as carteiraId, c.nome as carteira, co.nome as corretora, t.nome_tesouro as titulo,
             date_format(t.vencimento, '%Y-%m-%d') as vencimento, date_format(a.data_aplicacao, '%Y-%m-%d') as dataAplicacao,
             cp.quantidade, cp.valor_bruto as valorBruto, cp.iof, cp.ir, cp.valor_liquido as valorLiquido,
             cp.status, cp.motivo_cancelamento as motivoCancelamento, cp.criado_por as criadoPor, u.nome as criadoPorNome
      from cupons cp
      join aplicacoes a on a.id = cp.aplicacao_id join carteiras c on c.id = a.carteira_id join corretoras co on co.id = a.corretora_id
      join titulos t on t.id = a.titulo_id join usuarios u on u.id = cp.criado_por
      where 1 = 1 ${f ? sql`and ${f}` : sql``} ${q.carteiraId ? sql`and a.carteira_id = ${q.carteiraId}` : sql``} ${q.corretoraId ? sql`and a.corretora_id = ${q.corretoraId}` : sql``} ${q.situacao === 'ativos' ? sql`and cp.status = 'ATIVA'` : sql``}
      order by cp.data_pagamento desc, cp.operacao_id, a.data_aplicacao, cp.id`);
    return linhas(r);
}

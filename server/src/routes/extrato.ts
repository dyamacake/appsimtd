import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { aplicacoes, corretoras, cupons, resgates, titulos } from '../db/schema.js';
import { registrarAuditoria } from '../auth/auditoria.js';
import { exigirPermissao, podeAcessarCarteira } from '../plugins/autenticacao.js';
import { classificar, casarCorretora, casarTitulo, lerExtrato, type TipoLinha } from '../importadores/extratoB3.js';
import { ErroResgate } from '../calculos/resgate.js';
import { ErroCupom } from '../calculos/cupom.js';
import { D } from '../calculos/tributos.js';
import { montarPlanoResgate } from './lancamentos.js';
import { montarPlanoCupom } from './cupons.js';
import { data, dec, erro, hojeSP, id, validarContexto } from './comum.js';

const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const q4 = (v: string | null) => (v === null ? '' : Number(v).toFixed(4));

class ErroLinha extends Error { constructor(public n: number, msg: string) { super(`Linha ${n} do extrato: ${msg}`); } }

export async function rotasExtrato(app: FastifyInstance) {
  const criar = { preHandler: exigirPermissao('lancamentos:criar') };

  app.post('/extrato/analisar', criar, async (req, reply) => {
    const arq = await req.file();
    if (!arq) return erro(reply, 400, 'Envie o arquivo do extrato (.xlsx ou .csv).');
    const campos = arq.fields as Record<string, { value?: string } | undefined>;
    const carteiraId = Number(campos.carteiraId?.value);
    const corretoraPadrao = campos.corretoraId?.value ? Number(campos.corretoraId.value) : null;
    if (!Number.isInteger(carteiraId) || carteiraId <= 0 || !podeAcessarCarteira(req.usuario!, carteiraId)) return erro(reply, 400, 'Escolha uma carteira válida.');
    const buf = await arq.toBuffer();

    let extrato;
    try { extrato = await lerExtrato(buf, arq.filename); }
    catch (e) { return erro(reply, 400, e instanceof Error && e.message.startsWith('Não encontrei') ? e.message : 'Não consegui ler o arquivo. Use o extrato em Excel (.xlsx) ou CSV.'); }

    const [catalogo, corrs, aps, rgs, cps] = await Promise.all([
      db.select({ id: titulos.id, nomeTesouro: titulos.nomeTesouro, vencimento: titulos.vencimento }).from(titulos),
      db.select({ id: corretoras.id, nome: corretoras.nome }).from(corretoras).where(eq(corretoras.ativa, true)),
      db.select({ t: aplicacoes.tituloId, d: aplicacoes.dataAplicacao, q: aplicacoes.quantidade }).from(aplicacoes).where(and(eq(aplicacoes.carteiraId, carteiraId), eq(aplicacoes.status, 'ATIVA'))),
      db.select({ t: aplicacoes.tituloId, d: resgates.dataResgate, q: resgates.quantidade }).from(resgates).innerJoin(aplicacoes, eq(aplicacoes.id, resgates.aplicacaoId)).where(and(eq(aplicacoes.carteiraId, carteiraId), eq(resgates.status, 'ATIVA'))),
      db.select({ t: aplicacoes.tituloId, d: cupons.dataPagamento }).from(cupons).innerJoin(aplicacoes, eq(aplicacoes.id, cupons.aplicacaoId)).where(and(eq(aplicacoes.carteiraId, carteiraId), eq(cupons.status, 'ATIVA'))),
    ]);
    const jaAp = new Set(aps.map((a) => `${a.t}|${a.d}|${q4(a.q)}`));
    const jaRg = new Map<string, number>();
    for (const r of rgs) jaRg.set(`${r.t}|${r.d}`, (jaRg.get(`${r.t}|${r.d}`) ?? 0) + Number(r.q));
    const jaCp = new Set(cps.map((c) => `${c.t}|${c.d}`));

    const linhas = extrato.linhas.map((l) => {
      const { tipo, motivo } = classificar(l);
      const avisos: string[] = [];
      if (motivo) avisos.push(motivo);
      const cand = tipo === 'ignorar' ? [] : casarTitulo(l.produto, catalogo);
      const tituloId = cand.length === 1 ? cand[0]!.id : null;
      if (tipo !== 'ignorar' && cand.length === 0) avisos.push('Título não encontrado no catálogo: escolha manualmente ou atualize os dados do Tesouro.');
      if (cand.length > 1) avisos.push('Mais de um título possível: escolha qual.');
      const corretoraId = casarCorretora(l.instituicao, corrs) ?? corretoraPadrao;
      if (tipo !== 'ignorar' && !corretoraId) avisos.push('Corretora não identificada: escolha uma.');
      if (tipo !== 'ignorar' && !l.data) avisos.push('Data inválida.');
      const qtdOk = Number(l.quantidade) > 0;
      if ((tipo === 'aplicacao' || tipo === 'resgate') && !qtdOk) avisos.push('Sem quantidade.');
      if ((tipo === 'aplicacao' || tipo === 'resgate') && !(Number(l.valor) > 0 || Number(l.pu) > 0)) avisos.push('Sem valor nem PU.');
      if (tipo === 'juros' && !(Number(l.valor) > 0)) avisos.push('Sem valor.');
      let duplicada = false;
      if (tituloId && l.data) {
        if (tipo === 'aplicacao') duplicada = jaAp.has(`${tituloId}|${l.data}|${q4(l.quantidade)}`);
        if (tipo === 'resgate') duplicada = Math.abs((jaRg.get(`${tituloId}|${l.data}`) ?? 0) - Number(l.quantidade)) < 0.0001 && qtdOk;
        if (tipo === 'juros') duplicada = jaCp.has(`${tituloId}|${l.data}`);
      }
      if (duplicada) avisos.push('Parece já estar lançada nesta carteira.');
      const completa = tipo !== 'ignorar' && !!tituloId && !!corretoraId && !!l.data && !avisos.some((a) => /^Sem |inválida/.test(a));
      return { ...l, tipo, tituloId, corretoraId, duplicada, avisos, selecionada: completa && !duplicada,
        candidatos: cand.map((t) => ({ id: t.id, rotulo: `${t.nomeTesouro} — venc. ${dataBR(t.vencimento)}` })) };
    });
    const cont = (t: TipoLinha) => linhas.filter((l) => l.tipo === t).length;
    return {
      arquivo: arq.filename, colunas: extrato.colunas, linhas,
      resumo: { total: linhas.length, aplicacoes: cont('aplicacao'), resgates: cont('resgate'), juros: cont('juros'), ignoradas: cont('ignorar'), duplicadas: linhas.filter((l) => l.duplicada).length, selecionadas: linhas.filter((l) => l.selecionada).length },
    };
  });

  const esquemaConfirmar = z.object({
    carteiraId: id,
    arquivo: z.string().max(200).optional(),
    linhas: z.array(z.object({
      n: z.number().int(), data, tipo: z.enum(['aplicacao', 'resgate', 'juros']), tituloId: id, corretoraId: id,
      quantidade: dec(8, 'Quantidade inválida.', true).nullish(), pu: dec(8, 'PU inválido.', true).nullish(), valor: dec(2, 'Valor inválido.', true).nullish(),
    })).min(1, 'Selecione ao menos uma linha.').max(2000),
  });

  app.post('/extrato/confirmar', criar, async (req, reply) => {
    const c = esquemaConfirmar.safeParse(req.body);
    if (!c.success) return erro(reply, 400, c.error.issues[0]?.message ?? 'Dados inválidos.');
    const u = req.usuario!;
    const { carteiraId } = c.data;
    if (!podeAcessarCarteira(u, carteiraId)) return erro(reply, 400, 'Carteira não encontrada.');
    const hoje = hojeSP();
    const venc = new Map((await db.select({ id: titulos.id, v: titulos.vencimento, juros: titulos.pagaJurosSemestrais }).from(titulos)).map((t) => [t.id, t]));
    const ordem = { aplicacao: 0, juros: 1, resgate: 2 } as const;
    const linhas = [...c.data.linhas].sort((a, b) => a.data.localeCompare(b.data) || ordem[a.tipo] - ordem[b.tipo] || a.n - b.n);
    const ctxOk = new Map<string, string | null>();
    const criados = { aplicacoes: 0, resgates: 0, juros: 0 };

    try {
      await db.transaction(async (tx) => {
        for (const l of linhas) {
          try {
            const chave = `${l.corretoraId}|${l.tituloId}`;
            if (!ctxOk.has(chave)) ctxOk.set(chave, await validarContexto({ carteiraId, corretoraId: l.corretoraId, tituloId: l.tituloId }, u));
            const msg = ctxOk.get(chave);
            if (msg) throw new ErroLinha(l.n, msg);
            if (l.data > hoje) throw new ErroLinha(l.n, 'data futura.');
            const qtd = l.quantidade ?? null, valor = l.valor ?? null;

            if (l.tipo === 'aplicacao') {
              if (!qtd || !D(qtd).gt(0)) throw new ErroLinha(l.n, 'informe a quantidade.');
              const total = valor && D(valor).gt(0) ? D(valor) : l.pu && D(l.pu).gt(0) ? D(l.pu).times(qtd).toDecimalPlaces(2) : null;
              if (!total) throw new ErroLinha(l.n, 'informe o valor ou o PU.');
              if (l.data > (venc.get(l.tituloId)?.v ?? '9999')) throw new ErroLinha(l.n, 'data posterior ao vencimento do título.');
              await tx.insert(aplicacoes).values({
                carteiraId, corretoraId: l.corretoraId, tituloId: l.tituloId, dataAplicacao: l.data, quantidade: D(qtd).toFixed(8),
                puCompra: total.div(qtd).toDecimalPlaces(8).toFixed(8), valorAplicado: total.toFixed(2), criadoPor: u.id,
              });
              criados.aplicacoes++;
            } else if (l.tipo === 'resgate') {
              if (!qtd || !D(qtd).gt(0)) throw new ErroLinha(l.n, 'informe a quantidade.');
              const pu = l.pu && D(l.pu).gt(0) ? D(l.pu).toFixed(8) : valor && D(valor).gt(0) ? D(valor).div(qtd).toDecimalPlaces(8).toFixed(8) : null;
              if (!pu) throw new ErroLinha(l.n, 'informe o PU ou o valor.');
              const p = await montarPlanoResgate({ carteiraId, corretoraId: l.corretoraId, tituloId: l.tituloId, dataResgate: l.data, modo: 'quantidade', quantidade: D(qtd).toFixed(8), pu, ajustes: [] }, tx, true);
              const operacaoId = randomUUID();
              await tx.insert(resgates).values(p.itens.map((i) => ({
                operacaoId, aplicacaoId: i.aplicacaoId, dataResgate: l.data, quantidade: i.quantidade, puResgate: p.pu.pu, valorBruto: i.valorBruto,
                custoAplicado: i.custoAplicado, ir: i.ir, iof: i.iof, taxaCustodia: i.taxaCustodia, valorLiquido: i.valorLiquido, criadoPor: u.id,
              })));
              criados.resgates++;
            } else {
              if (!venc.get(l.tituloId)?.juros) throw new ErroLinha(l.n, 'este título não paga juros semestrais.');
              if (!valor || !D(valor).gt(0)) throw new ErroLinha(l.n, 'informe o valor dos juros.');
              const p = await montarPlanoCupom({ carteiraId, corretoraId: l.corretoraId, tituloId: l.tituloId, dataPagamento: l.data, valorBruto: valor, ajustes: [] }, tx);
              const ids = p.itens.map((i) => i.aplicacaoId);
              const dup = await tx.select({ id: cupons.id }).from(cupons)
                .where(and(eq(cupons.dataPagamento, l.data), eq(cupons.status, 'ATIVA'), sql`${cupons.aplicacaoId} in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`)).limit(1);
              if (dup.length) throw new ErroLinha(l.n, 'já há juros registrados nesta data para este título.');
              const operacaoId = randomUUID();
              await tx.insert(cupons).values(p.itens.map((i) => ({
                operacaoId, aplicacaoId: i.aplicacaoId, dataPagamento: l.data, quantidade: i.quantidade, valorBruto: i.valorBruto,
                iof: i.iof, ir: i.ir, valorLiquido: i.valorLiquido, criadoPor: u.id,
              })));
              criados.juros++;
            }
          } catch (e) {
            if (e instanceof ErroLinha) throw e;
            if (e instanceof ErroResgate || e instanceof ErroCupom) throw new ErroLinha(l.n, e.message.replace(/^./, (m) => m.toLowerCase()));
            throw e;
          }
        }
      });
    } catch (e) {
      if (e instanceof ErroLinha) return erro(reply, 400, `${e.message} Nada foi importado: corrija ou desmarque a linha e tente de novo.`);
      throw e;
    }
    await registrarAuditoria({ usuarioId: u.id, acao: 'IMPORTAR_EXTRATO', entidade: 'lancamentos', entidadeId: c.data.arquivo ?? null, depois: { carteiraId, ...criados } });
    return reply.code(201).send({ criados });
  });
}

import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import type { UsuarioSessao } from '../auth/sessao.js';
import { exigirPermissao } from '../plugins/autenticacao.js';
import { calcularPainel, type Fluxo, type LotePainel, type Preco, type SelicDia } from '../calculos/painel.js';
import { D } from '../calculos/tributos.js';
import { filtroCarteiras, hojeSP, linhas } from './comum.js';

export async function rotasPainel(app: FastifyInstance) {
  app.get('/painel', { preHandler: exigirPermissao('dados:ler') }, async (req) => {
    const q = z.object({
      carteiraId: z.coerce.number().int().positive().optional(),
      corretoraId: z.coerce.number().int().positive().optional(),
      tituloId: z.coerce.number().int().positive().optional(),
      base: z.enum(['resgate', 'base']).default('resgate'),
      dias: z.coerce.number().int().min(5).max(730).default(90),
    }).parse(req.query);
    return montarPainel(req.usuario!, q);
  });
}

export type FiltroPainel = { carteiraId?: number; corretoraId?: number; tituloId?: number; base: 'resgate' | 'base'; dias: number };

export async function montarPainel(u: UsuarioSessao, q: FiltroPainel) {
    const hoje = hojeSP();

    const f = filtroCarteiras(u, sql`a.carteira_id`);
    const filtros = sql`${f ? sql`and ${f}` : sql``}
      ${q.carteiraId ? sql`and a.carteira_id = ${q.carteiraId}` : sql``}
      ${q.corretoraId ? sql`and a.corretora_id = ${q.corretoraId}` : sql``}
      ${q.tituloId ? sql`and a.titulo_id = ${q.tituloId}` : sql``}`;

    const brutos = linhas<Record<string, unknown>>(await db.execute(sql`
      select a.id, a.carteira_id as carteiraId, c.nome as carteira, a.corretora_id as corretoraId, co.nome as corretora,
             a.titulo_id as tituloId, t.nome_tesouro as titulo, date_format(t.vencimento, '%Y-%m-%d') as vencimento,
             t.indexador, t.paga_juros_semestrais as pagaJuros, date_format(a.data_aplicacao, '%Y-%m-%d') as dataAplicacao,
             a.quantidade, a.valor_aplicado as valorAplicado, a.taxa_contratada as taxaContratada,
             coalesce((select sum(r.quantidade) from resgates r where r.aplicacao_id = a.id and r.status = 'ATIVA'), 0) as qtdResgatada,
             coalesce((select sum(r.custo_aplicado) from resgates r where r.aplicacao_id = a.id and r.status = 'ATIVA'), 0) as custoBaixado
      from aplicacoes a join carteiras c on c.id = a.carteira_id join corretoras co on co.id = a.corretora_id join titulos t on t.id = a.titulo_id
      where a.status = 'ATIVA' ${filtros}`));
    const lotes: LotePainel[] = brutos.map((l) => ({
      id: Number(l.id), carteiraId: Number(l.carteiraId), carteira: String(l.carteira), corretoraId: Number(l.corretoraId), corretora: String(l.corretora),
      tituloId: Number(l.tituloId), titulo: String(l.titulo), vencimento: String(l.vencimento), indexador: String(l.indexador), pagaJuros: Boolean(l.pagaJuros),
      dataAplicacao: String(l.dataAplicacao), quantidade: String(l.quantidade), valorAplicado: String(l.valorAplicado),
      taxaContratada: l.taxaContratada === null ? null : String(l.taxaContratada), qtdResgatada: String(l.qtdResgatada), custoBaixado: String(l.custoBaixado),
    }));

    const tituloIds = [...new Set(lotes.map((l) => l.tituloId))];
    const lista = (xs: number[]) => sql.join(xs.map((x) => sql`${x}`), sql`, `);
    let precos: Preco[] = [];
    let fluxos: Fluxo[] = [];
    if (tituloIds.length) {
      const corte = new Date(Date.parse(`${hoje}T12:00:00Z`) - (q.dias + 20) * 86_400_000).toISOString().slice(0, 10);
      const mapa = (rs: Record<string, unknown>[]): Preco[] => rs.map((p) => ({
        tituloId: Number(p.tituloId), dataBase: String(p.dataBase), puVenda: p.puVenda === null ? null : String(p.puVenda), puBase: p.puBase === null ? null : String(p.puBase),
      }));
      precos = mapa(linhas<Record<string, unknown>>(await db.execute(sql`
        select titulo_id as tituloId, date_format(data_base, '%Y-%m-%d') as dataBase, pu_venda as puVenda, pu_base as puBase
        from precos_td where titulo_id in (${lista(tituloIds)}) and data_base >= ${corte} and data_base <= ${hoje}`)));
      // títulos sem preço recente (ex.: vencidos): últimos dois preços conhecidos
      for (const tid of tituloIds.filter((t) => !precos.some((p) => p.tituloId === t)))
        precos.push(...mapa(linhas<Record<string, unknown>>(await db.execute(sql`
          select titulo_id as tituloId, date_format(data_base, '%Y-%m-%d') as dataBase, pu_venda as puVenda, pu_base as puBase
          from precos_td where titulo_id = ${tid} and data_base <= ${hoje} order by data_base desc limit 2`))));
      fluxos = linhas<Record<string, unknown>>(await db.execute(sql`
        select aplicacao_id as aplicacaoId, date_format(data_resgate, '%Y-%m-%d') as dataResgate, quantidade
        from resgates where status = 'ATIVA' and aplicacao_id in (${lista(lotes.map((l) => l.id))})`))
        .map((r) => ({ aplicacaoId: Number(r.aplicacaoId), dataResgate: String(r.dataResgate), quantidade: String(r.quantidade) }));
    }
    const corteSelic = new Date(Date.parse(`${hoje}T12:00:00Z`) - (q.dias + 20) * 86_400_000).toISOString().slice(0, 10);
    const selic = linhas<Record<string, unknown>>(await db.execute(sql`
      select date_format(data, '%Y-%m-%d') as data, taxa_dia as taxaDia from selic_diaria where data >= ${corteSelic} and data <= ${hoje}`))
      .map((s): SelicDia => ({ data: String(s.data), taxaDia: String(s.taxaDia) }));

    const calc = calcularPainel({ lotes, fluxos, precos, selic, base: q.base, hoje, dias: q.dias });

    // realizado: resgates e juros recebidos (somente lançamentos ativos)
    const [[rg], [cp]] = await Promise.all([
      db.execute(sql`select count(distinct r.operacao_id) as operacoes, coalesce(sum(r.valor_bruto),0) as bruto, coalesce(sum(r.custo_aplicado),0) as custo,
                       coalesce(sum(r.iof),0) as iof, coalesce(sum(r.ir),0) as ir, coalesce(sum(r.taxa_custodia),0) as custodia, coalesce(sum(r.valor_liquido),0) as liquido
                     from resgates r join aplicacoes a on a.id = r.aplicacao_id where r.status = 'ATIVA' and a.status = 'ATIVA' ${filtros}`).then((r) => linhas<Record<string, unknown>>(r)),
      db.execute(sql`select coalesce(sum(cp.valor_bruto),0) as bruto, coalesce(sum(cp.iof),0) as iof, coalesce(sum(cp.ir),0) as ir, coalesce(sum(cp.valor_liquido),0) as liquido
                     from cupons cp join aplicacoes a on a.id = cp.aplicacao_id where cp.status = 'ATIVA' and a.status = 'ATIVA' ${filtros}`).then((r) => linhas<Record<string, unknown>>(r)),
    ]);
    const f2 = (v: unknown) => D(String(v ?? 0)).toFixed(2);
    const resgatado = { operacoes: Number(rg?.operacoes ?? 0), valorBruto: f2(rg?.bruto), rendimento: D(String(rg?.bruto ?? 0)).minus(String(rg?.custo ?? 0)).toFixed(2), iof: f2(rg?.iof), ir: f2(rg?.ir), taxaCustodia: f2(rg?.custodia), valorLiquido: f2(rg?.liquido) };
    const juros = { valorBruto: f2(cp?.bruto), iof: f2(cp?.iof), ir: f2(cp?.ir), valorLiquido: f2(cp?.liquido) };

    // resultado total líquido: o que está em aberto (líquido de imposto) + o que já entrou − o que foi aplicado
    const aplicadoTotal = lotes.reduce((s, l) => s.plus(l.valorAplicado), D(0));
    const completo = calc.resumo.posicoesSemPreco === 0;
    const resultado = completo
      ? D(calc.resumo.liquidoEstimado).plus(resgatado.valorLiquido).plus(juros.valorLiquido).minus(aplicadoTotal) : null;

    return {
      base: q.base, dias: q.dias, hoje,
      resumo: { ...calc.resumo, aplicadoTotal: aplicadoTotal.toFixed(2),
        resultadoTotal: resultado ? resultado.toFixed(2) : null,
        resultadoTotalPct: resultado && aplicadoTotal.gt(0) ? Number(resultado.div(aplicadoTotal).times(100).toFixed(4)) : null },
      posicoes: calc.posicoes, serie: calc.serie, resgatado, juros,
    };
}

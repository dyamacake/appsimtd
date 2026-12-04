import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/conexao.js';
import { carteiras, corretoras } from '../db/schema.js';
import type { UsuarioSessao } from '../auth/sessao.js';
import { hojeSP } from '../routes/comum.js';
import { listarAplicacoes, listarResgates } from '../routes/lancamentos.js';
import { listarCupons } from '../routes/cupons.js';
import { montarPainel } from '../routes/painel.js';
import { fmtData, fmtNum, type Linha, type Relatorio, type Tabela } from './tipos.js';

export type TipoRelatorio = 'posicoes' | 'aplicacoes' | 'resgates' | 'juros' | 'completo';
export type FiltroRelatorio = { carteiraId?: number; corretoraId?: number; base: 'resgate' | 'base' };

const IDX: Record<string, string> = { SELIC: 'Selic', PRE: 'Prefixado', IPCA: 'IPCA+' };
const caract = (idx: unknown, juros: unknown) => `${IDX[String(idx)] ?? String(idx)}${juros ? ', juros semestrais' : ''}`;
const n = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const soma = (ls: Linha[], k: string) => ls.reduce((s, l) => s + (Number(l[k]) || 0), 0);
type Bruta = Record<string, unknown>;

function tabelaPosicoes(painel: Awaited<ReturnType<typeof montarPainel>>): Tabela {
  const linhas: Linha[] = painel.posicoes.map((p) => ({
    carteira: p.carteira, corretora: p.corretora, titulo: p.titulo, vencimento: p.vencimento, caract: caract(p.indexador, p.pagaJuros),
    taxaMedia: n(p.taxaMedia), saldo: n(p.saldo), aplicado: n(p.valorAplicado), puAtual: n(p.puAtual), dataPreco: p.dataPreco,
    atualizado: n(p.valorAtualizado), rendimento: n(p.rendimento), rentabilidade: p.rentabilidadePct, diaPct: p.valorizacaoDiaPct,
    imposto: n(p.impostoEstimado), liquido: n(p.liquidoEstimado),
  }));
  return {
    nome: 'Posições', titulo: 'Posições em aberto por ativo', linhas,
    colunas: [
      { chave: 'carteira', titulo: 'Carteira', tipo: 'texto', largura: 14 }, { chave: 'corretora', titulo: 'Corretora', tipo: 'texto', largura: 14 },
      { chave: 'titulo', titulo: 'Título', tipo: 'texto', largura: 30 }, { chave: 'vencimento', titulo: 'Vencimento', tipo: 'data', largura: 12 },
      { chave: 'caract', titulo: 'Característica', tipo: 'texto', largura: 22, pdf: false },
      { chave: 'taxaMedia', titulo: 'Taxa contr. % a.a.', tipo: 'moeda', largura: 11 }, { chave: 'saldo', titulo: 'Saldo (qtd.)', tipo: 'qtd', largura: 11 },
      { chave: 'aplicado', titulo: 'Aplicado (R$)', tipo: 'moeda', largura: 14 }, { chave: 'puAtual', titulo: 'PU atual (R$)', tipo: 'moeda', largura: 13, pdf: false },
      { chave: 'dataPreco', titulo: 'Data do preço', tipo: 'data', largura: 12, pdf: false },
      { chave: 'atualizado', titulo: 'Atualizado (R$)', tipo: 'moeda', largura: 14 }, { chave: 'rendimento', titulo: 'Rendimento (R$)', tipo: 'moeda', largura: 13 },
      { chave: 'rentabilidade', titulo: 'Rend. %', tipo: 'pct', largura: 9 }, { chave: 'diaPct', titulo: 'Dia %', tipo: 'pct', largura: 8 },
      { chave: 'imposto', titulo: 'Imposto est. (R$)', tipo: 'moeda', largura: 13 }, { chave: 'liquido', titulo: 'Líquido est. (R$)', tipo: 'moeda', largura: 14 },
    ],
    totais: { aplicado: soma(linhas, 'aplicado'), atualizado: soma(linhas, 'atualizado'), rendimento: soma(linhas, 'rendimento'), imposto: soma(linhas, 'imposto'), liquido: soma(linhas, 'liquido') },
  };
}

function tabelaAplicacoes(rs: Bruta[]): Tabela {
  const linhas: Linha[] = rs.map((a) => ({
    data: String(a.dataAplicacao), carteira: String(a.carteira), corretora: String(a.corretora), titulo: String(a.titulo), vencimento: String(a.vencimento),
    caract: caract(a.indexador, a.pagaJurosSemestrais), qtd: n(a.quantidade), pu: n(a.puCompra), valor: n(a.valorAplicado), taxa: n(a.taxaContratada),
    saldo: n(a.saldoQuantidade), situacao: a.status === 'ATIVA' ? (Number(a.saldoQuantidade) === 0 ? 'Resgatada' : 'Ativa') : 'Cancelada',
  }));
  const ativas = linhas.filter((l) => l.situacao !== 'Cancelada');
  return {
    nome: 'Aplicações', titulo: 'Aplicações', linhas,
    colunas: [
      { chave: 'data', titulo: 'Data', tipo: 'data', largura: 12 }, { chave: 'carteira', titulo: 'Carteira', tipo: 'texto', largura: 14 }, { chave: 'corretora', titulo: 'Corretora', tipo: 'texto', largura: 14 },
      { chave: 'titulo', titulo: 'Título', tipo: 'texto', largura: 30 }, { chave: 'vencimento', titulo: 'Vencimento', tipo: 'data', largura: 12 },
      { chave: 'caract', titulo: 'Característica', tipo: 'texto', largura: 22, pdf: false }, { chave: 'qtd', titulo: 'Qtd.', tipo: 'qtd', largura: 10 },
      { chave: 'pu', titulo: 'PU (R$)', tipo: 'moeda', largura: 13 }, { chave: 'valor', titulo: 'Valor aplicado (R$)', tipo: 'moeda', largura: 16 },
      { chave: 'taxa', titulo: 'Taxa % a.a.', tipo: 'moeda', largura: 10 }, { chave: 'saldo', titulo: 'Saldo (qtd.)', tipo: 'qtd', largura: 11 }, { chave: 'situacao', titulo: 'Situação', tipo: 'texto', largura: 11 },
    ],
    totais: { valor: soma(ativas, 'valor') },
  };
}

function tabelaResgates(rs: Bruta[]): Tabela {
  const linhas: Linha[] = rs.map((r) => ({
    data: String(r.dataResgate), carteira: String(r.carteira), corretora: String(r.corretora), titulo: String(r.titulo), lote: String(r.dataAplicacao),
    qtd: n(r.quantidade), pu: n(r.puResgate), bruto: n(r.valorBruto), custo: n(r.custoAplicado), rend: n(r.rendimento), iof: n(r.iof), ir: n(r.ir),
    custodia: n(r.taxaCustodia), liquido: n(r.valorLiquido), situacao: r.status === 'ATIVA' ? 'Ativo' : 'Cancelado',
  }));
  const ativos = linhas.filter((l) => l.situacao === 'Ativo');
  return {
    nome: 'Resgates', titulo: 'Resgates (por lote)', linhas,
    colunas: [
      { chave: 'data', titulo: 'Data', tipo: 'data', largura: 12 }, { chave: 'carteira', titulo: 'Carteira', tipo: 'texto', largura: 14 }, { chave: 'corretora', titulo: 'Corretora', tipo: 'texto', largura: 14 },
      { chave: 'titulo', titulo: 'Título', tipo: 'texto', largura: 28 }, { chave: 'lote', titulo: 'Lote (aplicação)', tipo: 'data', largura: 12 }, { chave: 'qtd', titulo: 'Qtd.', tipo: 'qtd', largura: 10 },
      { chave: 'pu', titulo: 'PU resgate (R$)', tipo: 'moeda', largura: 13, pdf: false }, { chave: 'bruto', titulo: 'Bruto (R$)', tipo: 'moeda', largura: 13 },
      { chave: 'custo', titulo: 'Custo (R$)', tipo: 'moeda', largura: 13, pdf: false }, { chave: 'rend', titulo: 'Rendimento (R$)', tipo: 'moeda', largura: 13 },
      { chave: 'iof', titulo: 'IOF (R$)', tipo: 'moeda', largura: 10 }, { chave: 'ir', titulo: 'IR (R$)', tipo: 'moeda', largura: 11 },
      { chave: 'custodia', titulo: 'Custódia (R$)', tipo: 'moeda', largura: 11 }, { chave: 'liquido', titulo: 'Líquido (R$)', tipo: 'moeda', largura: 13 }, { chave: 'situacao', titulo: 'Situação', tipo: 'texto', largura: 10 },
    ],
    totais: { qtd: soma(ativos, 'qtd'), bruto: soma(ativos, 'bruto'), custo: soma(ativos, 'custo'), rend: soma(ativos, 'rend'), iof: soma(ativos, 'iof'), ir: soma(ativos, 'ir'), custodia: soma(ativos, 'custodia'), liquido: soma(ativos, 'liquido') },
  };
}

function tabelaJuros(rs: Bruta[]): Tabela {
  const linhas: Linha[] = rs.map((c) => ({
    data: String(c.dataPagamento), carteira: String(c.carteira), corretora: String(c.corretora), titulo: String(c.titulo), lote: String(c.dataAplicacao),
    qtd: n(c.quantidade), bruto: n(c.valorBruto), iof: n(c.iof), ir: n(c.ir), liquido: n(c.valorLiquido), situacao: c.status === 'ATIVA' ? 'Ativo' : 'Cancelado',
  }));
  const ativos = linhas.filter((l) => l.situacao === 'Ativo');
  return {
    nome: 'Juros semestrais', titulo: 'Juros semestrais recebidos', linhas,
    colunas: [
      { chave: 'data', titulo: 'Data', tipo: 'data', largura: 12 }, { chave: 'carteira', titulo: 'Carteira', tipo: 'texto', largura: 14 }, { chave: 'corretora', titulo: 'Corretora', tipo: 'texto', largura: 14 },
      { chave: 'titulo', titulo: 'Título', tipo: 'texto', largura: 30 }, { chave: 'lote', titulo: 'Lote (aplicação)', tipo: 'data', largura: 12 }, { chave: 'qtd', titulo: 'Qtd.', tipo: 'qtd', largura: 10 },
      { chave: 'bruto', titulo: 'Bruto (R$)', tipo: 'moeda', largura: 13 }, { chave: 'iof', titulo: 'IOF (R$)', tipo: 'moeda', largura: 10 }, { chave: 'ir', titulo: 'IR (R$)', tipo: 'moeda', largura: 11 },
      { chave: 'liquido', titulo: 'Líquido (R$)', tipo: 'moeda', largura: 13 }, { chave: 'situacao', titulo: 'Situação', tipo: 'texto', largura: 10 },
    ],
    totais: { bruto: soma(ativos, 'bruto'), iof: soma(ativos, 'iof'), ir: soma(ativos, 'ir'), liquido: soma(ativos, 'liquido') },
  };
}

export async function montarRelatorio(u: UsuarioSessao, tipo: TipoRelatorio, f: FiltroRelatorio): Promise<Relatorio> {
  const [cart] = f.carteiraId ? await db.select().from(carteiras).where(eq(carteiras.id, f.carteiraId)).limit(1) : [];
  const [corr] = f.corretoraId ? await db.select().from(corretoras).where(eq(corretoras.id, f.corretoraId)).limit(1) : [];
  const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const filtros = [cart ? `carteira ${cart.nome}` : 'todas as carteiras', corr ? `corretora ${corr.nome}` : 'todas as corretoras'].join(' · ');
  const nomes: Record<TipoRelatorio, string> = { posicoes: 'Posições e valorização', aplicacoes: 'Aplicações', resgates: 'Resgates', juros: 'Juros semestrais', completo: 'Relatório completo' };
  const rel: Relatorio = { titulo: `Tesouro Direto — ${nomes[tipo]}`, subtitulo: `Gerado em ${agora} · ${filtros}`, tabelas: [] };
  const q = { carteiraId: f.carteiraId, corretoraId: f.corretoraId };

  if (tipo === 'posicoes' || tipo === 'completo') {
    const p = await montarPainel(u, { ...q, base: f.base, dias: 90 });
    const r = p.resumo, m = (v: string | number) => `R$ ${fmtNum(Number(v), 2)}`;
    const pc = (v: number | null) => (v === null ? '—' : `${fmtNum(v, 2)}%`);
    rel.subtitulo += ` · valor atualizado pelo ${f.base === 'base' ? 'PU Base' : 'PU de resgate'}`;
    rel.resumo = [
      ['Valor aplicado (em aberto)', m(r.valorAplicado)],
      ['Valor atualizado' + (r.dataReferencia ? ` (preços de ${fmtData(r.dataReferencia)})` : ''), m(r.valorAtualizado)],
      ['Rendimento', `${m(r.rendimento)} (${pc(r.rentabilidadePct)})`],
      ['Valorização do dia', `${m(r.valorizacaoDia)} (${pc(r.valorizacaoDiaPct)})`],
      ['Selic do dia', r.selicDiaPct === null ? '—' : `${fmtNum(r.selicDiaPct, 4)}% a.d.${r.selicData ? ` (${fmtData(r.selicData)})` : ''}`],
      ['Imposto estimado se resgatar hoje', m(r.impostoEstimado)], ['Líquido estimado', m(r.liquidoEstimado)],
      [`Resgates realizados (${p.resgatado.operacoes})`, `bruto ${m(p.resgatado.valorBruto)} · IR ${m(p.resgatado.ir)} · IOF ${m(p.resgatado.iof)} · líquido ${m(p.resgatado.valorLiquido)}`],
      ['Juros semestrais recebidos', `bruto ${m(p.juros.valorBruto)} · IR ${m(p.juros.ir)} · líquido ${m(p.juros.valorLiquido)}`],
      ['Resultado total líquido', r.resultadoTotal === null ? '— (há posição sem preço)' : `${m(r.resultadoTotal)} (${pc(r.resultadoTotalPct)})`],
    ];
    rel.tabelas.push(tabelaPosicoes(p));
  }
  if (tipo === 'aplicacoes' || tipo === 'completo') rel.tabelas.push(tabelaAplicacoes(await listarAplicacoes(u, { ...q, situacao: 'todas' }) as Bruta[]));
  if (tipo === 'resgates' || tipo === 'completo') rel.tabelas.push(tabelaResgates(await listarResgates(u, { ...q, situacao: 'todos' }) as Bruta[]));
  if (tipo === 'juros' || tipo === 'completo') rel.tabelas.push(tabelaJuros(await listarCupons(u, { ...q, situacao: 'todos' }) as Bruta[]));
  void hojeSP; void inArray;
  return rel;
}

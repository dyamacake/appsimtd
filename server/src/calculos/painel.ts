import { arred2, D, Decimal, diasEntre, tributos } from './tributos.js';

export type BasePU = 'resgate' | 'base';
export type LotePainel = {
  id: number; carteiraId: number; carteira: string; corretoraId: number; corretora: string;
  tituloId: number; titulo: string; vencimento: string; indexador: string; pagaJuros: boolean;
  dataAplicacao: string; quantidade: string; valorAplicado: string; taxaContratada: string | null;
  qtdResgatada: string; custoBaixado: string;
};
export type Preco = { tituloId: number; dataBase: string; puVenda: string | null; puBase: string | null };
export type Fluxo = { aplicacaoId: number; dataResgate: string; quantidade: string };
export type SelicDia = { data: string; taxaDia: string };

const puDe = (p: Preco, base: BasePU) => (base === 'base' ? (p.puBase ?? p.puVenda) : (p.puVenda ?? p.puBase));

/** Preço mais recente até a data (e o imediatamente anterior), considerando a base escolhida. */
function precoAte(lista: Preco[] | undefined, data: string, base: BasePU) {
  if (!lista) return null;
  let atual: { dataBase: string; pu: Decimal } | null = null;
  for (let i = lista.length - 1; i >= 0; i--) {
    const p = lista[i]!;
    const pu = puDe(p, base);
    if (p.dataBase > data || pu === null) continue;
    if (!atual) { atual = { dataBase: p.dataBase, pu: D(pu) }; continue; }
    return { ...atual, anterior: { dataBase: p.dataBase, pu: D(pu) } };
  }
  return atual ? { ...atual, anterior: null } : null;
}

const pct = (n: Decimal | null) => (n ? Number(n.times(100).toFixed(6)) : null);

type Acum = {
  carteiraId: number; carteira: string; corretoraId: number; corretora: string; tituloId: number; titulo: string;
  vencimento: string; indexador: string; pagaJuros: boolean; lotes: number;
  saldo: Decimal; custo: Decimal; custoComPreco: Decimal; valor: Decimal; iof: Decimal; ir: Decimal;
  difDia: Decimal; baseDia: Decimal; taxaSoma: Decimal; taxaPeso: Decimal;
  dataPreco: string | null; puAtual: Decimal | null; semPreco: boolean;
};

export function calcularPainel(e: { lotes: LotePainel[]; fluxos: Fluxo[]; precos: Preco[]; selic: SelicDia[]; base: BasePU; hoje: string; dias: number }) {
  const precosPor = new Map<number, Preco[]>();
  for (const p of [...e.precos].sort((a, b) => a.dataBase.localeCompare(b.dataBase))) precosPor.set(p.tituloId, [...(precosPor.get(p.tituloId) ?? []), p]);

  // ───── posições (carteira × corretora × título), só lotes com saldo
  const pos = new Map<string, Acum>();
  for (const l of e.lotes) {
    const saldo = D(l.quantidade).minus(l.qtdResgatada);
    if (saldo.lte(0)) continue;
    const chave = `${l.carteiraId}|${l.corretoraId}|${l.tituloId}`;
    const a = pos.get(chave) ?? {
      carteiraId: l.carteiraId, carteira: l.carteira, corretoraId: l.corretoraId, corretora: l.corretora, tituloId: l.tituloId,
      titulo: l.titulo, vencimento: l.vencimento, indexador: l.indexador, pagaJuros: l.pagaJuros, lotes: 0,
      saldo: D(0), custo: D(0), custoComPreco: D(0), valor: D(0), iof: D(0), ir: D(0), difDia: D(0), baseDia: D(0),
      taxaSoma: D(0), taxaPeso: D(0), dataPreco: null, puAtual: null, semPreco: false,
    };
    pos.set(chave, a);
    const custoRem = D(l.valorAplicado).minus(l.custoBaixado);
    a.lotes++; a.saldo = a.saldo.plus(saldo); a.custo = a.custo.plus(custoRem);
    if (l.taxaContratada) { a.taxaSoma = a.taxaSoma.plus(D(l.taxaContratada).times(custoRem)); a.taxaPeso = a.taxaPeso.plus(custoRem); }

    const pr = precoAte(precosPor.get(l.tituloId), e.hoje, e.base);
    if (!pr) { a.semPreco = true; continue; }
    const bruto = arred2(saldo.times(pr.pu));
    const t = tributos(bruto, custoRem, diasEntre(l.dataAplicacao, e.hoje));
    a.valor = a.valor.plus(bruto); a.custoComPreco = a.custoComPreco.plus(custoRem);
    a.iof = a.iof.plus(t.iof); a.ir = a.ir.plus(t.ir);
    a.puAtual = pr.pu; a.dataPreco = !a.dataPreco || pr.dataBase > a.dataPreco ? pr.dataBase : a.dataPreco;
    if (pr.anterior && l.dataAplicacao < pr.dataBase) { // já estava na carteira no dia anterior
      a.difDia = a.difDia.plus(saldo.times(pr.pu.minus(pr.anterior.pu)));
      a.baseDia = a.baseDia.plus(saldo.times(pr.anterior.pu));
    }
  }

  const posicoes = [...pos.values()].map((a) => {
    const rend = a.valor.minus(a.custoComPreco);
    return {
      carteiraId: a.carteiraId, carteira: a.carteira, corretoraId: a.corretoraId, corretora: a.corretora, tituloId: a.tituloId,
      titulo: a.titulo, vencimento: a.vencimento, indexador: a.indexador, pagaJuros: a.pagaJuros, lotes: a.lotes,
      saldo: a.saldo.toFixed(8), valorAplicado: a.custo.toFixed(2),
      taxaMedia: a.taxaPeso.gt(0) ? a.taxaSoma.div(a.taxaPeso).toFixed(4) : null,
      puAtual: a.puAtual ? a.puAtual.toFixed(2) : null, dataPreco: a.dataPreco, semPreco: a.semPreco,
      valorAtualizado: a.dataPreco ? a.valor.toFixed(2) : null,
      rendimento: a.dataPreco ? rend.toFixed(2) : null,
      rentabilidadePct: a.dataPreco && a.custoComPreco.gt(0) ? pct(rend.div(a.custoComPreco)) : null,
      impostoEstimado: a.dataPreco ? a.iof.plus(a.ir).toFixed(2) : null,
      liquidoEstimado: a.dataPreco ? a.valor.minus(a.iof).minus(a.ir).toFixed(2) : null,
      valorizacaoDia: a.baseDia.gt(0) ? a.difDia.toFixed(2) : null,
      valorizacaoDiaPct: a.baseDia.gt(0) ? pct(a.difDia.div(a.baseDia)) : null,
    };
  }).sort((x, y) => x.carteira.localeCompare(y.carteira) || x.corretora.localeCompare(y.corretora) || x.vencimento.localeCompare(y.vencimento));

  // ───── resumo
  const soma = (f: (a: Acum) => Decimal) => [...pos.values()].reduce((s, a) => s.plus(f(a)), D(0));
  const valor = soma((a) => a.valor), custoPrec = soma((a) => a.custoComPreco);
  const imposto = soma((a) => a.iof.plus(a.ir));
  const dif = soma((a) => a.difDia), baseDia = soma((a) => a.baseDia);
  const dataRef = posicoes.reduce<string | null>((m, p) => (p.dataPreco && (!m || p.dataPreco > m) ? p.dataPreco : m), null);
  const selicRef = dataRef ? [...e.selic].filter((s) => s.data <= dataRef).sort((a, b) => b.data.localeCompare(a.data))[0] ?? null : null;
  const diaPct = baseDia.gt(0) ? pct(dif.div(baseDia)) : null;
  const selicPct = selicRef ? Number(D(selicRef.taxaDia).toFixed(6)) : null;
  const resumo = {
    valorAplicado: soma((a) => a.custo).toFixed(2),
    valorAtualizado: valor.toFixed(2), rendimento: valor.minus(custoPrec).toFixed(2),
    rentabilidadePct: custoPrec.gt(0) ? pct(valor.minus(custoPrec).div(custoPrec)) : null,
    impostoEstimado: imposto.toFixed(2), liquidoEstimado: valor.minus(imposto).toFixed(2),
    valorizacaoDia: dif.toFixed(2), valorizacaoDiaPct: diaPct,
    selicDiaPct: selicPct, selicData: selicRef?.data ?? null,
    diferencaPP: diaPct !== null && selicPct !== null ? Number((diaPct - selicPct).toFixed(6)) : null,
    dataReferencia: dataRef, posicoesSemPreco: posicoes.filter((p) => p.semPreco).length,
  };

  // ───── série diária da carteira vs. Selic (retorno do dia sobre as quantidades do dia anterior; aportes e resgates não distorcem)
  const corte = new Date(Date.parse(`${e.hoje}T12:00:00Z`) - e.dias * 86_400_000).toISOString().slice(0, 10);
  const usados = new Set(e.lotes.map((l) => l.tituloId));
  const datas = [...new Set(e.precos.filter((p) => usados.has(p.tituloId) && p.dataBase <= e.hoje).map((p) => p.dataBase))].sort();
  const selicPor = new Map(e.selic.map((s) => [s.data, s.taxaDia]));
  const fluxosPor = new Map<number, Fluxo[]>();
  for (const f of e.fluxos) fluxosPor.set(f.aplicacaoId, [...(fluxosPor.get(f.aplicacaoId) ?? []), f]);

  const serie: { data: string; carteiraPct: number | null; selicPct: number | null; carteiraAcum: number; selicAcum: number }[] = [];
  let accC = D(1), accS = D(1);
  for (let i = 1; i < datas.length; i++) {
    const d = datas[i]!, dp = datas[i - 1]!;
    if (d < corte) continue;
    let num = D(0), den = D(0);
    for (const l of e.lotes) {
      if (l.dataAplicacao > dp) continue;
      const resg = (fluxosPor.get(l.id) ?? []).filter((f) => f.dataResgate <= dp).reduce((s, f) => s.plus(f.quantidade), D(0));
      const q = D(l.quantidade).minus(resg);
      if (q.lte(0)) continue;
      const pd = precoAte(precosPor.get(l.tituloId), d, e.base), pp = precoAte(precosPor.get(l.tituloId), dp, e.base);
      if (!pd || !pp) continue;
      num = num.plus(q.times(pd.pu.minus(pp.pu))); den = den.plus(q.times(pp.pu));
    }
    const r = den.gt(0) ? num.div(den) : null;
    const sTxt = selicPor.get(d);
    const s = sTxt !== undefined ? D(sTxt).div(100) : null;
    if (r && s) { accC = accC.times(r.plus(1)); accS = accS.times(s.plus(1)); }
    serie.push({ data: d, carteiraPct: pct(r), selicPct: s ? Number(D(sTxt!).toFixed(6)) : null,
      carteiraAcum: Number(accC.minus(1).times(100).toFixed(4)), selicAcum: Number(accS.minus(1).times(100).toFixed(4)) });
  }
  return { posicoes, resumo, serie };
}

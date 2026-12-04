import { arred2, D, Decimal, diasEntre, tributos } from './tributos.js';

export type Lote = {
  id: number;
  dataAplicacao: string;   // YYYY-MM-DD
  quantidade: string;      // quantidade original da aplicação
  valorAplicado: string;   // R$ da aplicação
  saldo: string;           // quantidade ainda não resgatada
  custoBaixado: string;    // soma do custo de resgates ativos já feitos neste lote
};

export type EntradaResgate = {
  dataResgate: string;
  pu: string;
  modo: 'valor' | 'quantidade';
  valor?: string;       // modo valor: R$ bruto; 0 = resgate total
  quantidade?: string;  // modo quantidade
};

export type ItemResgate = {
  aplicacaoId: number; dataAplicacao: string; dias: number;
  quantidade: string; valorBruto: string; custoAplicado: string; rendimento: string;
  aliquotaIOF: string; aliquotaIR: string;
  iof: string; ir: string; taxaCustodia: string; valorLiquido: string;
};

export class ErroResgate extends Error {}

const Q8 = (d: Decimal) => d.toDecimalPlaces(8, Decimal.ROUND_HALF_UP);

/** Distribui o resgate pelos lotes, do mais antigo para o mais novo (FIFO), e calcula IOF e IR de cada lote. */
export function planejarResgate(lotes: Lote[], e: EntradaResgate) {
  const pu = D(e.pu);
  if (!pu.gt(0)) throw new ErroResgate('Informe um PU de resgate maior que zero.');
  const ordenados = [...lotes].sort((a, b) => a.dataAplicacao.localeCompare(b.dataAplicacao) || a.id - b.id);
  const saldoTotal = ordenados.reduce((s, l) => s.plus(l.saldo), D(0));
  if (!saldoTotal.gt(0)) throw new ErroResgate('Não há saldo disponível para resgate nesta data.');
  const valorMaximo = arred2(saldoTotal.times(pu));

  let alvoQtd: Decimal;
  let alvoValor: Decimal | null = null; // quando o usuário informa o valor, a soma dos lotes fecha exatamente nele
  if (e.modo === 'valor') {
    const v = D(e.valor || 0);
    if (v.lt(0)) throw new ErroResgate('O valor do resgate não pode ser negativo.');
    if (v.isZero()) alvoQtd = saldoTotal; // zero = resgate total
    else {
      if (v.gt(valorMaximo.plus('0.01')))
        throw new ErroResgate(`O valor informado excede o saldo disponível (R$ ${valorMaximo.toFixed(2)} ao PU informado).`);
      alvoQtd = Decimal.min(Q8(v.div(pu)), saldoTotal);
      alvoValor = v;
    }
  } else {
    const q = D(e.quantidade || 0);
    if (!q.gt(0)) throw new ErroResgate('Informe a quantidade a resgatar.');
    if (q.gt(saldoTotal.plus('0.00000001')))
      throw new ErroResgate(`A quantidade informada excede o saldo disponível (${saldoTotal.toFixed(8)}).`);
    alvoQtd = Decimal.min(q, saldoTotal);
  }

  // 1) quantidade por lote (FIFO)
  let restante = alvoQtd;
  const partes: { lote: Lote; q: Decimal }[] = [];
  for (const lote of ordenados) {
    if (restante.lte(0)) break;
    const q = Decimal.min(D(lote.saldo), restante);
    partes.push({ lote, q });
    restante = restante.minus(q);
  }

  // 2) valores por lote
  let somaBruto = D(0);
  const itens: ItemResgate[] = partes.map(({ lote, q }, i) => {
    const ultimo = i === partes.length - 1;
    const bruto = alvoValor && ultimo ? alvoValor.minus(somaBruto) : arred2(q.times(pu));
    somaBruto = somaBruto.plus(bruto);
    const esgota = q.eq(lote.saldo);
    const custo = esgota
      ? D(lote.valorAplicado).minus(lote.custoBaixado)
      : arred2(D(lote.valorAplicado).times(q).div(lote.quantidade));
    const dias = diasEntre(lote.dataAplicacao, e.dataResgate);
    const t = tributos(bruto, custo, dias);
    return {
      aplicacaoId: lote.id, dataAplicacao: lote.dataAplicacao, dias,
      quantidade: q.toFixed(8), valorBruto: bruto.toFixed(2), custoAplicado: custo.toFixed(2), rendimento: t.rendimento.toFixed(2),
      aliquotaIOF: t.aliqIOF.times(100).toFixed(0), aliquotaIR: t.aliqIR.times(100).toFixed(1),
      iof: t.iof.toFixed(2), ir: t.ir.toFixed(2), taxaCustodia: '0.00',
      valorLiquido: bruto.minus(t.ir).minus(t.iof).toFixed(2),
    };
  });
  return { itens, totais: somar(itens), saldoTotal: saldoTotal.toFixed(8), valorMaximo: valorMaximo.toFixed(2) };
}

export function somar(itens: ItemResgate[]) {
  const s = (k: 'quantidade' | 'valorBruto' | 'custoAplicado' | 'rendimento' | 'iof' | 'ir' | 'taxaCustodia' | 'valorLiquido') =>
    itens.reduce((a, i) => a.plus(i[k]), D(0));
  return {
    quantidade: s('quantidade').toFixed(8), valorBruto: s('valorBruto').toFixed(2), custoAplicado: s('custoAplicado').toFixed(2),
    rendimento: s('rendimento').toFixed(2), iof: s('iof').toFixed(2), ir: s('ir').toFixed(2),
    taxaCustodia: s('taxaCustodia').toFixed(2), valorLiquido: s('valorLiquido').toFixed(2),
  };
}

/** Aplica correções manuais (valores do extrato) a um item e recalcula o líquido. */
export function ajustarItem(item: ItemResgate, aj: { ir?: string; iof?: string; taxaCustodia?: string }): ItemResgate {
  const ir = aj.ir !== undefined ? D(aj.ir).toFixed(2) : item.ir;
  const iof = aj.iof !== undefined ? D(aj.iof).toFixed(2) : item.iof;
  const taxaCustodia = aj.taxaCustodia !== undefined ? D(aj.taxaCustodia).toFixed(2) : item.taxaCustodia;
  const liquido = D(item.valorBruto).minus(ir).minus(iof).minus(taxaCustodia);
  return { ...item, ir, iof, taxaCustodia, valorLiquido: liquido.toFixed(2) };
}

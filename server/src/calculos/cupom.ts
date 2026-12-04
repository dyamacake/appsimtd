import { arred2, D, Decimal, diasEntre, tributos } from './tributos.js';

export type LoteCupom = { id: number; dataAplicacao: string; qtdNaData: string };
export type ItemCupom = {
  aplicacaoId: number; dataAplicacao: string; dias: number; quantidade: string;
  valorBruto: string; aliquotaIR: string; iof: string; ir: string; valorLiquido: string;
};
export class ErroCupom extends Error {}

/** Divide o pagamento de juros entre os lotes, proporcional à quantidade detida na data. IR regressivo pelo prazo de cada lote. */
export function planejarCupom(lotes: LoteCupom[], dataPagamento: string, valorBruto: string) {
  const v = D(valorBruto);
  if (!v.gt(0)) throw new ErroCupom('Informe o valor bruto dos juros recebidos.');
  const ord = [...lotes].sort((a, b) => a.dataAplicacao.localeCompare(b.dataAplicacao) || a.id - b.id);
  const total = ord.reduce((s, l) => s.plus(l.qtdNaData), D(0));
  if (!total.gt(0)) throw new ErroCupom('Não havia títulos em carteira nesta data para receber juros.');

  let acumulado = D(0);
  const itens: ItemCupom[] = ord.map((l, i) => {
    const ultimo = i === ord.length - 1;
    const bruto = ultimo ? v.minus(acumulado) : arred2(v.times(l.qtdNaData).div(total));
    acumulado = acumulado.plus(bruto);
    const dias = diasEntre(l.dataAplicacao, dataPagamento);
    const t = tributos(bruto, D(0), dias); // o cupom é rendimento integral
    return {
      aplicacaoId: l.id, dataAplicacao: l.dataAplicacao, dias, quantidade: D(l.qtdNaData).toFixed(8),
      valorBruto: bruto.toFixed(2), aliquotaIR: t.aliqIR.times(100).toFixed(1),
      iof: t.iof.toFixed(2), ir: t.ir.toFixed(2), valorLiquido: bruto.minus(t.iof).minus(t.ir).toFixed(2),
    };
  });
  return { itens, totais: somarCupom(itens) };
}

export function somarCupom(itens: ItemCupom[]) {
  const s = (k: 'valorBruto' | 'iof' | 'ir' | 'valorLiquido') => itens.reduce((a, i) => a.plus(i[k]), D(0)).toFixed(2);
  return { valorBruto: s('valorBruto'), iof: s('iof'), ir: s('ir'), valorLiquido: s('valorLiquido') };
}

export function ajustarCupom(i: ItemCupom, aj: { iof?: string; ir?: string }): ItemCupom {
  const iof = aj.iof !== undefined ? D(aj.iof).toFixed(2) : i.iof;
  const ir = aj.ir !== undefined ? D(aj.ir).toFixed(2) : i.ir;
  return { ...i, iof, ir, valorLiquido: D(i.valorBruto).minus(iof).minus(ir).toFixed(2) };
}
export type { Decimal };

import { Decimal } from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export { Decimal };

export const D = (v: Decimal.Value) => new Decimal(v);
export const arred2 = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** IOF regressivo sobre o rendimento, do 1º ao 30º dia (Decreto 6.306/2007); a partir do 30º dia, zero. */
const IOF_PERCENTUAL = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3, 0];
export const aliquotaIOF = (dias: number) =>
  dias >= 30 ? D(0) : D(IOF_PERCENTUAL[Math.max(dias, 1) - 1] ?? 0).div(100);

/** IR regressivo da renda fixa, pelo prazo corrido da aplicação. */
export const aliquotaIR = (dias: number) =>
  D(dias <= 180 ? '0.225' : dias <= 360 ? '0.20' : dias <= 720 ? '0.175' : '0.15');

export const diasEntre = (inicioISO: string, fimISO: string) =>
  Math.round((Date.parse(`${fimISO}T00:00:00Z`) - Date.parse(`${inicioISO}T00:00:00Z`)) / 86_400_000);

/** Rendimento, IOF (sobre o rendimento) e IR (sobre rendimento menos IOF). Sem rendimento positivo, sem imposto. */
export function tributos(bruto: Decimal, custo: Decimal, dias: number) {
  const rendimento = bruto.minus(custo);
  if (rendimento.lte(0)) return { rendimento, iof: D(0), ir: D(0), aliqIOF: D(0), aliqIR: aliquotaIR(dias) };
  const aliqIOF = aliquotaIOF(dias);
  const aliqIR = aliquotaIR(dias);
  const iof = arred2(rendimento.times(aliqIOF));
  const ir = arred2(rendimento.minus(iof).times(aliqIR));
  return { rendimento, iof, ir, aliqIOF, aliqIR };
}

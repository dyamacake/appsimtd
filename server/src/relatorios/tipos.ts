export type Coluna = {
  chave: string; titulo: string; tipo: 'texto' | 'data' | 'moeda' | 'qtd' | 'pct'; largura: number;
  pdf?: boolean; // false = só aparece no Excel
};
export type Linha = Record<string, string | number | null>;
export type Tabela = { nome: string; titulo: string; colunas: Coluna[]; linhas: Linha[]; totais?: Record<string, number> };
export type Relatorio = { titulo: string; subtitulo: string; resumo?: [string, string][]; tabelas: Tabela[] };

// formatação pt-BR (PDF)
export const fmtNum = (v: number, casas: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const fmtData = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export function fmtCelula(c: Coluna, v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  switch (c.tipo) {
    case 'moeda': return fmtNum(Number(v), 2);
    case 'qtd': return fmtNum(Number(v), 4);
    case 'pct': return `${fmtNum(Number(v), 2)}%`;
    case 'data': return fmtData(String(v));
    default: return String(v);
  }
}

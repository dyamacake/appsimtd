/** Erro de chave duplicada do MySQL (o Drizzle embrulha o erro original em `cause`). */
export function ehDuplicado(e: unknown): boolean {
  const x = e as { code?: string; cause?: { code?: string } };
  return x?.code === 'ER_DUP_ENTRY' || x?.cause?.code === 'ER_DUP_ENTRY';
}
export const idParam = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

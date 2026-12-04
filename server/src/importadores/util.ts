/** minúsculas, sem acentos, espaços normalizados */
export const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** "1.234,56" -> "1234.56" (string, para DECIMAL). Vazio/inválido -> null. */
export function numeroBR(s: string | undefined): string | null {
  if (!s) return null;
  const t = s.trim().replace(/\./g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? t : null;
}

/** "31/12/2025" -> "2025-12-31" */
export function dataBR(s: string | undefined): string | null {
  const m = s?.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export const dataISO = (d: Date) => d.toISOString().slice(0, 10);
export const dataBRde = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return dataISO(d);
}

export async function comTentativas<T>(fn: () => Promise<T>, tentativas = 3): Promise<T> {
  let ultimo: unknown;
  for (let i = 1; i <= tentativas; i++) {
    try { return await fn(); }
    catch (e) {
      ultimo = e;
      if (i < tentativas) await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
  throw ultimo;
}

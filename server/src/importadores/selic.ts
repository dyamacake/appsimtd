import { max, sql } from 'drizzle-orm';
import { db } from '../db/conexao.js';
import { selicDiaria } from '../db/schema.js';
import { env } from '../env.js';
import { comTentativas, dataBRde, dataISO, dataBR, numeroBR, somarDias } from './util.js';

const SERIE_DIARIA = 11;  // Selic, % ao dia
const SERIE_ANUAL = 1178; // Selic anualizada base 252, % ao ano
const INICIO_PADRAO = '2002-01-01';
const JANELA_ANOS = 5;     // a API do BCB limita consultas diárias a 10 anos

type Ponto = { data: string; valor: string };

async function baixarSerie(codigo: number, ini: string, fim: string): Promise<Ponto[]> {
  const url = `${env.BCB_SGS_BASE}/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=${dataBRde(ini)}&dataFinal=${dataBRde(fim)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`API do Banco Central (série ${codigo}) respondeu HTTP ${r.status}.`);
  const j = (await r.json()) as { data: string; valor: string }[];
  return j.flatMap((p) => {
    const data = dataBR(p.data);
    const valor = p.valor?.includes(',') ? numeroBR(p.valor) : p.valor; // SGS devolve ponto decimal
    return data && valor ? [{ data, valor }] : [];
  });
}

/** Divide [ini, fim] em janelas de até JANELA_ANOS anos. */
export function janelas(ini: string, fim: string): [string, string][] {
  const out: [string, string][] = [];
  let a = ini;
  while (a <= fim) {
    const ano = Number(a.slice(0, 4)) + JANELA_ANOS;
    const limite = `${ano}${a.slice(4)}`;
    const b = somarDias(limite, -1) < fim ? somarDias(limite, -1) : fim;
    out.push([a, b]);
    a = somarDias(b, 1);
  }
  return out;
}

export async function importarSelic(completo: boolean) {
  const hoje = dataISO(new Date());
  let ini = INICIO_PADRAO;
  if (!completo) {
    const [u] = await db.select({ d: max(selicDiaria.data) }).from(selicDiaria);
    if (u?.d) ini = somarDias(u.d, -7); // reprocessa uma semana
  }

  const dia = new Map<string, string>();
  const aa = new Map<string, string>();
  let avisoAnual = '';
  for (const [a, b] of janelas(ini, hoje)) {
    for (const p of await comTentativas(() => baixarSerie(SERIE_DIARIA, a, b))) dia.set(p.data, p.valor);
    try { for (const p of await comTentativas(() => baixarSerie(SERIE_ANUAL, a, b))) aa.set(p.data, p.valor); }
    catch { avisoAnual = ' Taxa anualizada (série 1178) indisponível nesta execução.'; }
  }

  const linhas = [...dia.entries()].map(([data, taxaDia]) => ({ data, taxaDia, taxaAa: aa.get(data) ?? null }));
  for (let i = 0; i < linhas.length; i += 500) {
    await db.insert(selicDiaria).values(linhas.slice(i, i + 500)).onDuplicateKeyUpdate({
      set: { taxaDia: sql`values(taxa_dia)`, taxaAa: sql`coalesce(values(taxa_aa), taxa_aa)` },
    });
  }
  const ultima = linhas.reduce((m, l) => (l.data > m ? l.data : m), '');
  return { registros: linhas.length, mensagem: `${linhas.length} dias de Selic gravados; último dia ${ultima || 'n/d'}.${avisoAnual}` };
}

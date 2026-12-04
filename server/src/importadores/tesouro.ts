import { eq, max, sql } from 'drizzle-orm';
import { db } from '../db/conexao.js';
import { precosTd, titulos } from '../db/schema.js';
import { env } from '../env.js';
import { comTentativas, dataBR, normalizar, numeroBR, somarDias } from './util.js';

// Dataset "Taxas dos Títulos Ofertados pelo Tesouro Direto" (Tesouro Transparente / CKAN)
const CKAN_PACOTE = 'https://www.tesourotransparente.gov.br/ckan/api/3/action/package_show?id=df56aa42-484a-4a59-8184-7676580c81e3';
const CSV_PADRAO =
  'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/PrecoTaxaTesouroDireto.csv';

type Classe = { indexador: 'SELIC' | 'PRE' | 'IPCA'; pagaJurosSemestrais: boolean };

/** Nome do título no CSV -> características. null = fora do escopo (ex.: IGPM+, extintos). */
export function classificarTitulo(nome: string): Classe | null {
  const n = normalizar(nome);
  const juros = n.includes('juros semestrais');
  if (n.includes('selic') || n.includes('reserva')) return { indexador: 'SELIC', pagaJurosSemestrais: false };
  if (n.includes('ipca')) return { indexador: 'IPCA', pagaJurosSemestrais: juros };
  if (n.includes('prefixado')) return { indexador: 'PRE', pagaJurosSemestrais: juros };
  if (n.includes('renda+') || n.includes('educa+')) return { indexador: 'IPCA', pagaJurosSemestrais: false };
  return null;
}

async function descobrirUrlCsv(): Promise<string> {
  if (env.TESOURO_CSV_URL) return env.TESOURO_CSV_URL;
  try {
    const r = await fetch(CKAN_PACOTE, { signal: AbortSignal.timeout(30_000) });
    const j = (await r.json()) as { result?: { resources?: { url?: string; format?: string }[] } };
    const achado = j.result?.resources?.find((x) => /PrecoTaxa.*\.csv$/i.test(x.url ?? ''));
    if (achado?.url) return achado.url;
  } catch { /* usa o endereço padrão */ }
  return CSV_PADRAO;
}

async function baixarTexto(url: string): Promise<string> {
  const r = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`Download do CSV do Tesouro falhou (HTTP ${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
  let texto = new TextDecoder('utf-8').decode(buf);
  if (texto.includes('\uFFFD')) texto = buf.toString('latin1');
  return texto.replace(/^\uFEFF/, '');
}

export type LinhaPreco = {
  nome: string; vencimento: string; dataBase: string;
  taxaCompra: string | null; taxaVenda: string | null;
  puCompra: string | null; puVenda: string | null; puBase: string | null;
};

/** Interpreta o CSV (separador ';', decimal com vírgula, datas dd/mm/aaaa). Reconhece colunas pelo nome. */
export function lerCsvTesouro(texto: string): { linhas: LinhaPreco[]; invalidas: number } {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim() !== '');
  const cab = (linhas.shift() ?? '').split(';').map((c) => normalizar(c.replace(/"/g, '')));
  const achar = (...partes: string[]) => cab.findIndex((c) => partes.every((p) => c.includes(p)));
  const col = {
    tipo: achar('tipo', 'titulo'), venc: achar('vencimento'), base: achar('data', 'base'),
    txC: achar('taxa', 'compra'), txV: achar('taxa', 'venda'),
    puC: achar('pu', 'compra'), puV: achar('pu', 'venda'), puB: achar('pu', 'base'),
  };
  if ([col.tipo, col.venc, col.base].some((i) => i < 0))
    throw new Error(`CSV do Tesouro em formato inesperado. Cabeçalho lido: ${cab.join(' | ')}`);

  const saida: LinhaPreco[] = [];
  let invalidas = 0;
  for (const l of linhas) {
    const c = l.split(';').map((x) => x.replace(/"/g, '').trim());
    const vencimento = dataBR(c[col.venc]);
    const dataBase = dataBR(c[col.base]);
    const nome = c[col.tipo];
    if (!nome || !vencimento || !dataBase) { invalidas++; continue; }
    saida.push({
      nome, vencimento, dataBase,
      taxaCompra: numeroBR(c[col.txC]), taxaVenda: numeroBR(c[col.txV]),
      puCompra: numeroBR(c[col.puC]), puVenda: numeroBR(c[col.puV]), puBase: numeroBR(c[col.puB]),
    });
  }
  return { linhas: saida, invalidas };
}

export async function gravarPrecos(linhas: LinhaPreco[]) {
  // 1) catálogo de títulos
  const novos = new Map<string, { nomeTesouro: string; vencimento: string } & Classe>();
  let ignoradas = 0;
  const nomesIgnorados = new Set<string>();
  const validas: (LinhaPreco & { chave: string })[] = [];
  for (const l of linhas) {
    const cl = classificarTitulo(l.nome);
    if (!cl) { ignoradas++; nomesIgnorados.add(l.nome); continue; }
    const chave = `${l.nome}|${l.vencimento}`;
    validas.push({ ...l, chave });
    if (!novos.has(chave)) novos.set(chave, { nomeTesouro: l.nome, vencimento: l.vencimento, ...cl });
  }
  const lista = [...novos.values()];
  for (let i = 0; i < lista.length; i += 500)
    await db.insert(titulos).values(lista.slice(i, i + 500)).onDuplicateKeyUpdate({ set: { nomeTesouro: sql`nome_tesouro` } });

  const ids = new Map<string, number>();
  for (const t of await db.select().from(titulos)) ids.set(`${t.nomeTesouro}|${t.vencimento}`, t.id);

  // 2) preços (idempotente: revisões do Tesouro sobrescrevem)
  let gravados = 0;
  for (let i = 0; i < validas.length; i += 500) {
    const lote = validas.slice(i, i + 500).flatMap((l) => {
      const tituloId = ids.get(l.chave);
      return tituloId ? [{ tituloId, dataBase: l.dataBase, taxaCompra: l.taxaCompra, taxaVenda: l.taxaVenda,
        puCompra: l.puCompra, puVenda: l.puVenda, puBase: l.puBase }] : [];
    });
    if (!lote.length) continue;
    await db.insert(precosTd).values(lote).onDuplicateKeyUpdate({
      set: {
        taxaCompra: sql`values(taxa_compra)`, taxaVenda: sql`values(taxa_venda)`,
        puCompra: sql`values(pu_compra)`, puVenda: sql`values(pu_venda)`, puBase: sql`values(pu_base)`,
      },
    });
    gravados += lote.length;
  }
  return { gravados, ignoradas, titulos: lista.length, nomesIgnorados: [...nomesIgnorados] };
}

export async function importarTesouro(completo: boolean) {
  const url = await descobrirUrlCsv();
  const texto = await comTentativas(() => baixarTexto(url));
  const { linhas, invalidas } = lerCsvTesouro(texto);
  if (!linhas.length) throw new Error('O CSV do Tesouro não trouxe nenhuma linha válida.');

  let alvo = linhas;
  if (!completo) {
    const [u] = await db.select({ d: max(precosTd.dataBase) }).from(precosTd);
    if (u?.d) { const corte = somarDias(u.d, -10); alvo = linhas.filter((l) => l.dataBase >= corte); } // reprocessa 10 dias (revisões)
  }
  const r = await gravarPrecos(alvo);
  const ultima = linhas.reduce((m, l) => (l.dataBase > m ? l.dataBase : m), '');
  return {
    registros: r.gravados,
    mensagem: `${r.gravados} preços gravados (${r.titulos} títulos); última data-base ${ultima}.` +
      (r.ignoradas ? ` ${r.ignoradas} linhas ignoradas (títulos fora do escopo: ${r.nomesIgnorados.slice(0, 3).join(', ')}).` : '') +
      (invalidas ? ` ${invalidas} linhas inválidas.` : ''),
  };
}

import ExcelJS from 'exceljs';
import { normalizar } from './util.js';

export type LinhaBruta = {
  n: number; data: string | null; produto: string; movimentacao: string; entradaSaida: string; instituicao: string;
  quantidade: string | null; pu: string | null; valor: string | null;
};
export type TipoLinha = 'aplicacao' | 'resgate' | 'juros' | 'ignorar';

// sinônimos (já normalizados) de cada coluna, em ordem de preferência
const SINONIMOS: Record<string, string[]> = {
  data: ['data', 'data da operacao', 'data do negocio', 'data de liquidacao', 'data movimentacao', 'data da movimentacao'],
  produto: ['produto', 'titulo', 'ativo', 'nome do titulo', 'descricao'],
  movimentacao: ['movimentacao', 'tipo de movimentacao', 'tipo de operacao', 'operacao', 'tipo', 'historico', 'natureza'],
  entradaSaida: ['entrada/saida', 'entrada saida', 'e/s', 'credito/debito'],
  instituicao: ['instituicao', 'instituicao financeira', 'corretora', 'agente'],
  quantidade: ['quantidade', 'qtd', 'qtde', 'quantidade de titulos'],
  pu: ['preco unitario', 'preco unit', 'pu', 'preco'],
  valor: ['valor da operacao', 'valor bruto', 'valor liquido', 'valor total', 'valor'],
};

function valorCelula(v: unknown): unknown {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const o = v as Record<string, unknown>;
    if ('result' in o) return o.result;
    if ('richText' in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join('');
    if ('text' in o) return o.text;
  }
  return v;
}
const texto = (v: unknown) => { const x = valorCelula(v); return x === null || x === undefined ? '' : x instanceof Date ? x.toISOString().slice(0, 10) : String(x).trim(); };

export function numero(v: unknown): string | null {
  const x = valorCelula(v);
  if (x === null || x === undefined || x === '') return null;
  if (typeof x === 'number') return Number.isFinite(x) ? String(x) : null;
  let t = String(x).replace(/R\$|\s/g, '');
  if (!t || t === '-' || t === '—') return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? t : null;
}
export function dataIso(v: unknown): string | null {
  const x = valorCelula(v);
  if (x instanceof Date) return Number.isNaN(x.getTime()) ? null : x.toISOString().slice(0, 10);
  const t = String(x ?? '').trim();
  let m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function lerCsv(buf: Buffer): { linhas: string[][]; numeros: number[] } {
  let t = new TextDecoder('utf-8').decode(buf);
  if (t.includes('\uFFFD')) t = buf.toString('latin1');
  t = t.replace(/^\uFEFF/, '');
  const todas = t.split(/\r?\n/).map((l, i) => ({ l, n: i + 1 })).filter((x) => x.l.trim());
  const linhas = todas.map((x) => x.l);
  const amostra = linhas.slice(0, 5).join('\n');
  const sep = [';', '\t', ','].map((s) => [s, amostra.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const parsed = linhas.map((l) => {
    const cel: string[] = []; let atual = '', aspas = false;
    for (const ch of l) {
      if (ch === '"') aspas = !aspas;
      else if (ch === sep && !aspas) { cel.push(atual); atual = ''; }
      else atual += ch;
    }
    cel.push(atual);
    return cel.map((c) => c.trim());
  });
  return { linhas: parsed, numeros: todas.map((x) => x.n) };
}

async function lerPlanilhas(buf: Buffer, nome: string): Promise<{ linhas: unknown[][]; numeros: number[] }[]> {
  if (/\.csv$/i.test(nome) || /\.txt$/i.test(nome)) return [lerCsv(buf)];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb.worksheets.map((ws) => {
    const linhas: unknown[][] = [], numeros: number[] = [];
    ws.eachRow({ includeEmpty: false }, (row) => { linhas.push((row.values as unknown[]).slice(1)); numeros.push(row.number); });
    return { linhas, numeros };
  });
}

/** Procura a linha de cabeçalho (nas 15 primeiras) e mapeia as colunas por nome. */
function mapearCabecalho(linhas: unknown[][]) {
  for (let i = 0; i < Math.min(15, linhas.length); i++) {
    const nomes = (linhas[i] ?? []).map((c) => normalizar(texto(c)));
    const col: Record<string, number> = {};
    for (const [campo, sins] of Object.entries(SINONIMOS)) {
      let idx = -1;
      for (const s of sins) { idx = nomes.findIndex((n, k) => n === s && !Object.values(col).includes(k)); if (idx >= 0) break; }
      if (idx >= 0) col[campo] = idx;
    }
    if (col.data !== undefined && col.produto !== undefined && (col.quantidade !== undefined || col.valor !== undefined))
      return { indice: i, col, nomes: Object.fromEntries(Object.entries(col).map(([c, k]) => [c, texto(linhas[i]![k])])) };
  }
  return null;
}

export async function lerExtrato(buf: Buffer, nomeArquivo: string) {
  for (const { linhas, numeros } of await lerPlanilhas(buf, nomeArquivo)) {
    const cab = mapearCabecalho(linhas);
    if (!cab) continue;
    const g = (r: unknown[], c: string) => (cab.col[c] === undefined ? undefined : r[cab.col[c]!]);
    const out: LinhaBruta[] = [];
    linhas.slice(cab.indice + 1).forEach((r, k) => {
      const produto = texto(g(r, 'produto'));
      if (!produto && !texto(g(r, 'data'))) return; // linha vazia
      out.push({
        n: numeros[cab.indice + 1 + k] ?? cab.indice + 2 + k, data: dataIso(g(r, 'data')), produto, movimentacao: texto(g(r, 'movimentacao')), entradaSaida: texto(g(r, 'entradaSaida')),
        instituicao: texto(g(r, 'instituicao')), quantidade: numero(g(r, 'quantidade')), pu: numero(g(r, 'pu')), valor: numero(g(r, 'valor')),
      });
    });
    return { colunas: cab.nomes, linhas: out };
  }
  throw new Error('Não encontrei o cabeçalho do extrato. Esperado: colunas como Data, Produto, Quantidade e Valor (extrato de movimentação da B3).');
}

const ALIAS_TITULO: [RegExp, string][] = [
  [/ntn-?b principal|ipca\+ ?principal/, 'tesouro ipca+'], [/ntn-?b/, 'tesouro ipca+ com juros semestrais'],
  [/ntn-?f/, 'tesouro prefixado com juros semestrais'], [/\bltn\b/, 'tesouro prefixado'], [/\blft\b/, 'tesouro selic'],
];

export function ehTesouro(produto: string) {
  const p = normalizar(produto);
  return /tesouro|\bltn\b|\blft\b|ntn-?[bf]/.test(p);
}

export function classificar(l: LinhaBruta): { tipo: TipoLinha; motivo?: string } {
  if (!ehTesouro(l.produto)) return { tipo: 'ignorar', motivo: 'Não é título do Tesouro Direto' };
  const m = normalizar(l.movimentacao), es = normalizar(l.entradaSaida);
  if (/resgate|venda|vencimento/.test(m)) return { tipo: 'resgate' };
  if (/juros|cupom|amortizacao|rendimento/.test(m)) return { tipo: 'juros' };
  if (/compra|aplicacao|investimento/.test(m)) return { tipo: 'aplicacao' };
  if (/liquidacao|transferencia|^$/.test(m)) {
    if (es.startsWith('entrada') || es.startsWith('credito')) return { tipo: 'aplicacao' };
    if (es.startsWith('saida') || es.startsWith('debito')) return { tipo: 'resgate' };
  }
  return { tipo: 'ignorar', motivo: `Movimentação não reconhecida: “${l.movimentacao || l.entradaSaida || 'sem tipo'}”` };
}

type Tit = { id: number; nomeTesouro: string; vencimento: string };
/** Casa "Tesouro IPCA+ com Juros Semestrais 2035" (ou código LFT/NTN-B + data) com o catálogo. Devolve todos os candidatos. */
export function casarTitulo(produto: string, catalogo: Tit[]): Tit[] {
  let p = normalizar(produto);
  for (const [re, nome] of ALIAS_TITULO) if (re.test(p)) { p = p.replace(re, nome); break; }
  const dataCompleta = p.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  const ano = dataCompleta ? dataCompleta[3] : (p.match(/(\d{4})\s*$/) ?? p.match(/\b(20\d{2})\b/))?.[1];
  const nome = p.replace(/\d{2}\/\d{2}\/\d{4}/, '').replace(/\b20\d{2}\b/, '').replace(/\s+/g, ' ').trim();
  const mesmoNome = catalogo.filter((t) => normalizar(t.nomeTesouro) === nome);
  if (dataCompleta) { const iso = `${dataCompleta[3]}-${dataCompleta[2]}-${dataCompleta[1]}`; const exato = mesmoNome.filter((t) => t.vencimento === iso); if (exato.length) return exato; }
  return ano ? mesmoNome.filter((t) => t.vencimento.startsWith(ano)) : [];
}

export function casarCorretora(instituicao: string, corretoras: { id: number; nome: string }[]): number | null {
  const i = normalizar(instituicao).replace(/\b(s\/a|s\.a\.|sa|ltda|cctvm|dtvm|ccvm|corretora|de|valores|mobiliarios|titulos|e|cambio)\b/g, '').replace(/\s+/g, ' ').trim();
  if (!i) return null;
  const achadas = corretoras.filter((c) => {
    const n = normalizar(c.nome).replace(/\s+/g, ' ').trim();
    return n && (i.includes(n) || n.includes(i) || i.split(' ')[0] === n.split(' ')[0]);
  });
  return achadas.length === 1 ? achadas[0]!.id : null;
}

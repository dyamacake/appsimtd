import PDFDocument from 'pdfkit';
import { fmtCelula, type Relatorio, type Tabela } from './tipos.js';

const M = 28, TAM = 7.5, ALT = 14;

function desenharTabela(doc: PDFKit.PDFDocument, t: Tabela) {
  const cols = t.colunas.filter((c) => c.pdf !== false);
  const larguraUtil = doc.page.width - 2 * M;
  const soma = cols.reduce((s, c) => s + c.largura, 0);
  const w = cols.map((c) => (c.largura / soma) * larguraUtil);
  const x0 = (i: number) => M + w.slice(0, i).reduce((s, v) => s + v, 0);
  const limite = () => doc.page.height - M - 18;

  const cabecalho = () => {
    const y = doc.y;
    doc.rect(M, y, larguraUtil, ALT + 4).fill('#0e5a52');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(TAM);
    cols.forEach((c, i) => doc.text(c.titulo, x0(i) + 3, y + 4, { width: w[i]! - 6, align: c.tipo === 'texto' || c.tipo === 'data' ? 'left' : 'right', lineBreak: false, ellipsis: true }));
    doc.y = y + ALT + 4; doc.fillColor('#000000');
  };
  const linha = (valores: string[], negrito: boolean, fundo?: string) => {
    if (doc.y + ALT > limite()) { doc.addPage(); cabecalho(); }
    const y = doc.y;
    if (fundo) doc.rect(M, y, larguraUtil, ALT).fill(fundo);
    doc.fillColor('#000000').font(negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(TAM);
    cols.forEach((c, i) => doc.text(valores[i] ?? '', x0(i) + 3, y + 3.5, { width: w[i]! - 6, align: c.tipo === 'texto' || c.tipo === 'data' ? 'left' : 'right', lineBreak: false, ellipsis: true }));
    doc.moveTo(M, y + ALT).lineTo(M + larguraUtil, y + ALT).strokeColor('#d3dbd9').lineWidth(0.4).stroke();
    doc.y = y + ALT;
  };

  doc.font('Helvetica-Bold').fontSize(11).fillColor('#000000').text(t.titulo, M, doc.y);
  doc.moveDown(0.3);
  if (doc.y + 3 * ALT > limite()) doc.addPage();
  cabecalho();
  t.linhas.forEach((l, k) => linha(cols.map((c) => fmtCelula(c, l[c.chave])), false, k % 2 ? '#f4f6f5' : undefined));
  if (!t.linhas.length) linha(['Nenhum registro.'], false);
  if (t.totais) linha(cols.map((c, i) => (i === 0 ? 'Total' : t.totais![c.chave] !== undefined ? fmtCelula(c, t.totais![c.chave]) : '')), true, '#e8eeec');
  if (t.totais) { doc.font('Helvetica-Oblique').fontSize(7).fillColor('#777777').text('Totais consideram apenas lançamentos ativos (cancelados não entram).', M, doc.y + 2); }
  doc.moveDown(1);
}

export function gerarPdf(r: Relatorio): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: M, bufferPages: true, info: { Title: r.titulo, Author: 'apptd3' } });
    const partes: Buffer[] = [];
    doc.on('data', (c: Buffer) => partes.push(c));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#000000').text(r.titulo, M, M);
    doc.font('Helvetica').fontSize(8.5).fillColor('#555555').text(r.subtitulo);
    doc.moveDown(0.8);
    if (r.resumo) {
      doc.fillColor('#000000').fontSize(9);
      for (const [k, v] of r.resumo) { doc.font('Helvetica-Bold').text(`${k}: `, { continued: true }).font('Helvetica').text(v); }
      doc.moveDown(1);
    }
    for (const t of r.tabelas) desenharTabela(doc, t);

    const paginas = doc.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      doc.switchToPage(paginas.start + i);
      doc.page.margins.bottom = 0; // permite escrever o rodapé sem criar página nova
      doc.font('Helvetica').fontSize(7.5).fillColor('#777777')
        .text(`Página ${i + 1} de ${paginas.count} · valores estimados; confira com o extrato da B3`, M, doc.page.height - 20, { width: doc.page.width - 2 * M, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}

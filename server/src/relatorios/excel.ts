import ExcelJS from 'exceljs';
import type { Coluna, Relatorio } from './tipos.js';

const FORMATO: Record<Coluna['tipo'], string | undefined> = { texto: undefined, data: 'dd/mm/yyyy', moeda: '#,##0.00', qtd: '#,##0.0000', pct: '0.00"%"' };

export async function gerarExcel(r: Relatorio): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'apptd3'; wb.created = new Date();

  if (r.resumo?.length) {
    const ws = wb.addWorksheet('Resumo');
    ws.addRow([r.titulo]).font = { bold: true, size: 14 };
    ws.addRow([r.subtitulo]).font = { color: { argb: 'FF666666' } };
    ws.addRow([]);
    for (const [k, v] of r.resumo) { const row = ws.addRow([k, v]); row.getCell(1).font = { bold: true }; }
    ws.getColumn(1).width = 44; ws.getColumn(2).width = 90;
  }

  for (const t of r.tabelas) {
    const ws = wb.addWorksheet(t.nome.slice(0, 31));
    const cab = ws.addRow(t.colunas.map((c) => c.titulo));
    cab.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cab.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E5A52' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
    cab.height = 30;
    t.colunas.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.largura + 2;
      if (FORMATO[c.tipo]) col.numFmt = FORMATO[c.tipo]!;
    });
    for (const l of t.linhas) {
      ws.addRow(t.colunas.map((c) => {
        const v = l[c.chave];
        if (v === null || v === undefined || v === '') return null;
        if (c.tipo === 'data') return new Date(`${String(v)}T12:00:00Z`);
        if (c.tipo === 'texto') return String(v);
        return Number(v);
      }));
    }
    if (t.totais) {
      const row = ws.addRow(t.colunas.map((c, i) => (i === 0 ? 'Total' : t.totais![c.chave] ?? null)));
      row.font = { bold: true };
      row.eachCell((c) => { c.border = { top: { style: 'thin' } }; });
      ws.addRow([]);
      ws.addRow(['Totais consideram apenas lançamentos ativos (cancelados não entram).']).font = { italic: true, color: { argb: 'FF777777' } };
    }
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    if (t.linhas.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1 + t.linhas.length, column: t.colunas.length } };
  }
  if (!wb.worksheets.length) wb.addWorksheet('Vazio');
  return Buffer.from(await wb.xlsx.writeBuffer());
}

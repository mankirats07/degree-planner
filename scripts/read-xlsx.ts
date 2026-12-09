// Reads every worksheet of an .xlsx file into plain rows of cell values (used by import-schedule).
import ExcelJS from 'exceljs';
import type { Cell } from './schedule-parser';

export async function readWorkbookRows(file: string): Promise<Cell[][][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  return wb.worksheets.map(ws => {
    const rows: Cell[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      rows[n - 1] = (row.values as unknown[]).slice(1).map(cellValue);
    });
    return Array.from(rows, r => r ?? []);
  });
}

function cellValue(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' || typeof v === 'number' || v instanceof Date) return v;
  if (typeof v === 'boolean') return String(v);
  const o = v as { richText?: { text: string }[]; result?: unknown; text?: string };
  if (o.richText) return o.richText.map(t => t.text).join('');
  if (o.result !== undefined) return cellValue(o.result);
  if (o.text !== undefined) return o.text;
  return String(v);
}

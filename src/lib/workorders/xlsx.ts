import ExcelJS from "exceljs";
import type { Cell, RawRow } from "./parse";

/** Reads the first sheet of a Momentus export, keeping which rows are bold (packages). */
export async function readExport(data: ArrayBuffer | Buffer, sheetName?: string): Promise<RawRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as ArrayBuffer);
  const ws = (sheetName && wb.getWorksheet(sheetName)) || wb.worksheets[0];
  if (!ws) throw new Error("The file has no worksheets.");
  const rows: RawRow[] = [];
  const width = Math.max(ws.columnCount, 17);
  for (let r = 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const cells: Cell[] = [];
    for (let c = 1; c <= width; c++) {
      const cell = row.getCell(c);
      // Momentus merges hierarchy rows across the sheet: only the first cell holds the value.
      cells.push(cell.isMerged && cell.master !== cell ? null : cellValue(cell.value));
    }
    const bold = !!(row.getCell(6).font?.bold || row.getCell(9).font?.bold);
    rows.push({ cells, bold: bold && cells.slice(5).some((v) => v != null && v !== "") });
  }
  return rows;
}

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v == null) return null;
  if (typeof v === "object" && !(v instanceof Date)) {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return (v.result as Cell) ?? null;
    if ("text" in v) return String(v.text);
    return null;
  }
  return v as Cell;
}

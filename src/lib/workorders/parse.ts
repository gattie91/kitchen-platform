/**
 * Momentus "Kitchen - Work Orders" export.
 *
 * Layout: a title row, a header row ("Space Description" in column F), then a
 * hierarchy written down columns A-D (A date, B event ID, C event name, D service
 * time) with work order lines from column F onwards. Package rows are bold;
 * the lines after a package belong to it until the next package or hierarchy row.
 */

export type Cell = string | number | boolean | Date | null | undefined;
export interface RawRow { cells: Cell[]; bold: boolean }

export interface WorkOrderLine {
  row: number; // 0-based row in the export
  date: string | null; // YYYY-MM-DD
  eventId: string;
  eventName: string;
  time: string;
  space: string;
  units: number | null; // Order Units as exported
  prepArea: string;
  description: string;
  notes: string;
  status: string;
  orderForm: string;
  charge: number | null;
  endTime: string;
  isPackage: boolean;
  packageRow: number | null; // row of the package this line sits in
  /** Quantity to produce: package lines use the package's Order Units. */
  qty: number | null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export const text = (v: Cell): string => {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  return String(v).replace(/ /g, " ").trim();
};

export const num = (v: Cell): number | null => {
  if (typeof v === "number") return v;
  const t = text(v).replace(/[$,]/g, "");
  if (t === "" || isNaN(Number(t))) return null;
  return Number(t);
};

/** "Monday, 26 October, 2026" to "2026-10-26". */
export function parseDateHeading(v: string): string | null {
  const m = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*,\s*(\d{1,2})\s+([a-z]+)\s*,?\s*(\d{4})/i.exec(v.trim());
  if (!m) return null;
  const month = MONTHS.indexOf(m[3].toLowerCase());
  if (month < 0) return null;
  return `${m[4]}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** Excel time (fraction of a day), Date or "07:00" to "07:00". */
export function timeText(v: Cell): string {
  if (typeof v === "number" && v < 1) {
    const mins = Math.round(v * 24 * 60);
    return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  }
  if (v instanceof Date) return `${String(v.getUTCHours()).padStart(2, "0")}:${String(v.getUTCMinutes()).padStart(2, "0")}`;
  const t = text(v);
  const m = /^(\d{1,2}):(\d{2})/.exec(t);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : t;
}

/** Removes Excel's escaped carriage returns and blank lines, keeps real line breaks. */
export function cleanText(v: string): string {
  return v
    .replace(/_x000D_/gi, "")
    .replace(/\\-/g, "-")
    .replace(/\r\n?/g, "\n")
    .replace(/ /g, " ")
    .replace(/\n[ \t]*\n+/g, "\n")
    .replace(/^'/, "")
    .trim();
}

const HEADERS: Record<string, keyof WorkOrderLine> = {
  "space description": "space",
  "order units": "units",
  preparea: "prepArea",
  description: "description",
  "item notes": "notes",
  "status - event": "status",
  "order form": "orderForm",
  "tax inclusive extended charge": "charge",
  "end time": "endTime",
};

export function parseWorkOrders(rows: RawRow[]): WorkOrderLine[] {
  const headerIdx = rows.findIndex((r, i) => i < 50 && text(r.cells[5]).toLowerCase() === "space description");
  if (headerIdx < 0) throw new Error('This does not look like a Momentus work order export: no "Space Description" header in column F.');
  const col: Partial<Record<keyof WorkOrderLine, number>> = {};
  rows[headerIdx].cells.forEach((c, i) => {
    const key = HEADERS[text(c).toLowerCase()];
    if (key && i >= 5) col[key] = i;
  });
  for (const need of ["space", "units", "description"] as const) {
    if (col[need] === undefined) throw new Error(`The export is missing the "${need}" column.`);
  }
  const get = (r: RawRow, k: keyof WorkOrderLine) => (col[k] === undefined ? undefined : r.cells[col[k]!]);

  const out: WorkOrderLine[] = [];
  let date: string | null = null, eventId = "", eventName = "", time = "";
  let pkg: WorkOrderLine | null = null;

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const isDetail = r.cells.slice(5).some((c) => text(c) !== "");
    if (!isDetail) {
      const level = [0, 1, 2, 3].find((c) => text(r.cells[c]) !== "");
      if (level === undefined) continue;
      pkg = null;
      const v = text(r.cells[level]);
      if (level === 0) { date = parseDateHeading(v) ?? date; eventId = ""; eventName = ""; time = ""; }
      if (level === 1) { eventId = v; eventName = ""; time = ""; }
      if (level === 2) { eventName = v; time = ""; }
      if (level === 3) time = timeText(r.cells[3]);
      continue;
    }
    const line: WorkOrderLine = {
      row: i, date, eventId, eventName, time,
      space: text(get(r, "space")),
      units: num(get(r, "units")),
      prepArea: text(get(r, "prepArea")),
      description: cleanText(text(get(r, "description"))),
      notes: cleanText(text(get(r, "notes"))),
      status: text(get(r, "status")),
      orderForm: text(get(r, "orderForm")),
      charge: num(get(r, "charge")),
      endTime: timeText(get(r, "endTime")),
      isPackage: r.bold,
      packageRow: null,
      qty: null,
    };
    if (r.bold) pkg = line;
    else if (pkg) line.packageRow = pkg.row;
    line.qty = pkg && !r.bold ? pkg.units : line.units;
    out.push(line);
  }
  return out;
}

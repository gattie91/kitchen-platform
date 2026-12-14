/**
 * Writes the app's ingredients back into the Excel workbook's Ingredients tab.
 *
 * Works on the file's XML directly, so everything else in the workbook (formulas, other tabs,
 * formatting, drop-downs, Office Scripts' targets) is kept as it is. Only the typed-in columns
 * are written, matched by their header names; any cell holding a formula is left alone, so the
 * allergen, dietary code and costing columns keep working out their own values in Excel.
 * Rows are matched on the ingredient code; new ingredients go into the first empty row.
 * Excel recalculates the whole workbook when the file is next opened.
 */
import JSZip from "jszip";

export interface WorkbookIngredient {
  code: string; description: string; supplier: string; supplierCode: string; price: number | null; ingredientsText: string;
  manualAllergens: string; vegan: string; vegetarian: string; halal: string; orderUom: string; packSize: number | null; packUom: string;
  status: string; notes: string;
}

/** Workbook header → field. The code column is found separately (its header starts with "Ingredient Code"). */
const COLUMNS: [string, keyof WorkbookIngredient][] = [
  ["Ingredient Description", "description"], ["Supplier", "supplier"], ["Supplier Code", "supplierCode"], ["Supplier Listed Price", "price"],
  ["Ingredients", "ingredientsText"], ["Manual Allergen Add", "manualAllergens"], ["Vegan", "vegan"], ["Vegetarian", "vegetarian"], ["Halal", "halal"],
  ["Order UOM", "orderUom"], ["Pack Size", "packSize"], ["Pack UOM", "packUom"], ["Status", "status"], ["Notes", "notes"],
];

export interface WriteBackResult { file: Uint8Array; updated: number; added: number; unchanged: number; sheetOnly: number; skippedFormulaCells: number; missingColumns: string[] }

const esc = (t: string) => t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&amp;/g, "&");
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map((m) => unesc(m[1] ?? "")).join("");

export const colLetters = (n: number) => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
export const colNumber = (ref: string) => [...ref.replace(/\d+$/, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

interface Cell { col: number; xml: string; attrs: string; inner: string }
interface Row { num: number; open: string; cells: Cell[]; xml: string }

function parseCells(inner: string): Cell[] {
  return [...inner.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((m) => ({ col: colNumber(attr(m[0], "r") ?? "A"), xml: m[0], attrs: m[1], inner: m[2] ?? "" }));
}

function cellValue(c: Cell | undefined, shared: string[]): string {
  if (!c) return "";
  const t = attr(`<c ${c.attrs}>`, "t");
  if (t === "inlineStr") return texts(c.inner);
  const v = c.inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
  if (v == null) return "";
  if (t === "s") return shared[Number(v)] ?? "";
  return unesc(v);
}

function cellXml(ref: string, style: string | undefined, value: string | number | null): string {
  const s = style ? ` s="${style}"` : "";
  if (value == null || value === "") return `<c r="${ref}"${s}/>`;
  if (typeof value === "number") return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

const same = (a: string, b: string | number | null) => (b == null || b === "" ? a === "" : typeof b === "number" ? a !== "" && Number(a) === b : a === b);

export async function writeIngredientsToWorkbook(input: ArrayBuffer | Uint8Array, items: WorkbookIngredient[]): Promise<WriteBackResult> {
  const zip = await JSZip.loadAsync(input);
  const read = async (p: string) => { const f = zip.file(p); if (!f) throw new Error(`This file is missing ${p}; is it an Excel workbook?`); return f.async("string"); };

  // Find the Ingredients sheet's file
  const wbXml = await read("xl/workbook.xml");
  const sheetTag = [...wbXml.matchAll(/<sheet\b[^>]*\/?>/g)].map((m) => m[0]).find((t) => unesc(attr(t, "name") ?? "") === "Ingredients");
  if (!sheetTag) throw new Error("The workbook has no Ingredients tab.");
  const rid = attr(sheetTag, "r:id");
  const rels = await read("xl/_rels/workbook.xml.rels");
  const relTag = [...rels.matchAll(/<Relationship\b[^>]*\/?>/g)].map((m) => m[0]).find((t) => attr(t, "Id") === rid);
  const target = relTag && attr(relTag, "Target");
  if (!target) throw new Error("Could not find the Ingredients tab inside the file.");
  const sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;

  const shared = zip.file("xl/sharedStrings.xml")
    ? [...(await read("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => texts((m[1] ?? "").replace(/<rPh\b[\s\S]*?<\/rPh>/g, "")))
    : [];

  const xml = await read(sheetPath);
  const dataStart = xml.indexOf("<sheetData");
  const openEnd = xml.indexOf(">", dataStart) + 1;
  if (xml[openEnd - 2] === "/") throw new Error("The Ingredients tab is empty.");
  const dataEnd = xml.indexOf("</sheetData>");
  const body = xml.slice(openEnd, dataEnd);
  const rows: Row[] = [...body.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)].map((m) => ({
    num: Number(attr(m[0], "r")), open: m[0].match(/^<row\b[^>]*?(?=\/?>)/)![0], cells: parseCells(m[2] ?? ""), xml: m[0],
  }));

  // Header row: the first row with an "Ingredient Description" header
  const header = rows.slice(0, 10).find((r) => r.cells.some((c) => cellValue(c, shared).trim() === "Ingredient Description"));
  if (!header) throw new Error('Could not find the header row (a column called "Ingredient Description") on the Ingredients tab.');
  const cols = new Map<string, number>();
  for (const c of header.cells) { const name = cellValue(c, shared).trim(); if (name && !cols.has(name)) cols.set(name, c.col); }
  const codeCol = [...cols.entries()].find(([name]) => name.startsWith("Ingredient Code"))?.[1];
  if (!codeCol) throw new Error('Could not find the "Ingredient Code" column on the Ingredients tab.');
  const descCol = cols.get("Ingredient Description")!;
  const missingColumns = COLUMNS.map(([h]) => h).filter((h) => !cols.has(h));
  const fields = COLUMNS.filter(([h]) => cols.has(h)).map(([h, f]) => [cols.get(h)!, f] as const);

  const byNum = new Map(rows.map((r) => [r.num, r]));
  const byCode = new Map<string, Row>();
  for (const r of rows) {
    if (r.num <= header.num) continue;
    const code = cellValue(r.cells.find((c) => c.col === codeCol), shared).trim();
    const desc = cellValue(r.cells.find((c) => c.col === descCol), shared).trim();
    if (code && desc && !byCode.has(code.toLowerCase())) byCode.set(code.toLowerCase(), r);
  }
  const appCodes = new Set(items.map((i) => i.code.trim().toLowerCase()));
  const sheetOnly = [...byCode.keys()].filter((c) => !appCodes.has(c)).length;

  // Rows free for new ingredients: below the header, with no description, in order
  const lastRow = rows.length ? rows[rows.length - 1].num : header.num;
  let nextFree = header.num + 1;
  const takeFreeRow = (): Row => {
    for (; ; nextFree++) {
      const r = byNum.get(nextFree);
      if (!r) { const created = { num: nextFree, open: `<row r="${nextFree}"`, cells: [], xml: "" }; byNum.set(nextFree, created); nextFree++; return created; }
      const desc = cellValue(r.cells.find((c) => c.col === descCol), shared).trim();
      const code = cellValue(r.cells.find((c) => c.col === codeCol), shared).trim();
      if (!desc && !byCode.has(code.toLowerCase())) { nextFree++; return r; }
    }
  };

  let updated = 0, added = 0, unchanged = 0, skippedFormulaCells = 0;
  const changed = new Set<Row>();
  const sorted = [...items].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  for (const item of sorted) {
    const existing = byCode.get(item.code.trim().toLowerCase());
    const row = existing ?? takeFreeRow();
    const writes: [number, string | number | null][] = [...fields.map(([col, f]) => [col, item[f]] as [number, string | number | null])];
    if (!existing) writes.unshift([codeCol, item.code.trim()]);
    let touched = false;
    for (const [col, value] of writes) {
      const i = row.cells.findIndex((c) => c.col === col);
      const cell = i >= 0 ? row.cells[i] : undefined;
      if (cell && /<f[\s>/]/.test(cell.inner)) { skippedFormulaCells++; continue; }
      if (same(cellValue(cell, shared), value)) continue;
      const style = cell ? attr(`<c ${cell.attrs}>`, "s") : undefined;
      const next: Cell = { col, xml: cellXml(`${colLetters(col)}${row.num}`, style, value), attrs: "", inner: "" };
      if (i >= 0) row.cells[i] = next;
      else { const at = row.cells.findIndex((c) => c.col > col); row.cells.splice(at < 0 ? row.cells.length : at, 0, next); }
      touched = true;
    }
    if (!existing) added++;
    else if (touched) updated++;
    else unchanged++;
    if (touched || !existing) changed.add(row);
  }

  // Rebuild sheetData: unchanged rows keep their original XML
  const allRows = [...byNum.values()].sort((a, b) => a.num - b.num);
  const rowXml = (r: Row) => {
    if (!changed.has(r)) return r.xml;
    const open = r.open.replace(/\sspans="[^"]*"/, "");
    // Drop the old saved results of this row's formulas, so every spreadsheet app works them out again
    for (const c of r.cells) if (/<f[\s>/]/.test(c.inner)) c.xml = c.xml.replace(/<v>[\s\S]*?<\/v>/, "").replace(/\st="(?:str|b|e|n)"/, "");
    return r.cells.length ? `${open}>${r.cells.map((c) => c.xml).join("")}</row>` : `${open}/>`;
  };
  let out = xml.slice(0, openEnd) + allRows.map(rowXml).join("") + xml.slice(dataEnd);
  const maxRow = Math.max(lastRow, ...allRows.map((r) => r.num));
  out = out.replace(/<dimension ref="([A-Z]+\d+):([A-Z]+)(\d+)"\s*\/>/, (m, a, c, r) => (Number(r) < maxRow ? `<dimension ref="${a}:${c}${maxRow}"/>` : m));
  zip.file(sheetPath, out);

  // Ask Excel to recalculate everything on open, so formula columns pick up the new values
  let wbOut = wbXml;
  if (/<calcPr\b/.test(wbOut)) wbOut = wbOut.replace(/<calcPr\b([^>]*?)(\/?)>/, (_, a: string, sl: string) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"${sl}>`);
  else {
    const after = ["</definedNames>", "</externalReferences>", "</functionGroups>", "</sheets>"].find((t) => wbOut.includes(t))!;
    wbOut = wbOut.replace(after, `${after}<calcPr fullCalcOnLoad="1"/>`);
  }
  zip.file("xl/workbook.xml", wbOut);

  const file = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  return { file, updated, added, unchanged, sheetOnly, skippedFormulaCells, missingColumns };
}

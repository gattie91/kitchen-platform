/**
 * Cleaning rules from ICC's Work Order Cleaner (v16): keep every dish, drop
 * surplus rows, split numbered custom menus into one line per dish.
 */
import type { WorkOrderLine } from "./parse";

export interface CleanOptions {
  /** Exact descriptions to drop (case and spacing ignored). */
  exactExclusions?: string[];
  /** Description fragments to drop. */
  partialExclusions?: string[];
  /** Order forms to drop when the form starts with one of these. */
  orderFormExclusions?: string[];
}

export const DEFAULT_CLEAN: Required<CleanOptions> = {
  exactExclusions: [],
  partialExclusions: ["nespresso", "barista external supply charge", "food external supply charge", "stand alone barista"],
  orderFormExclusions: ["setups - foc"],
};

export interface CleanResult {
  kept: WorkOrderLine[];
  removed: { line: WorkOrderLine; reason: string }[];
  splitMenus: number;
}

export const norm = (s: string) => s.replace(/ /g, " ").replace(/\s+/g, " ").trim().toLowerCase();

export function cleanWorkOrders(lines: WorkOrderLine[], opts: CleanOptions = {}): CleanResult {
  const o = { ...DEFAULT_CLEAN, ...opts };
  const exact = new Set(o.exactExclusions.map(norm));
  const kept: WorkOrderLine[] = [];
  const removed: CleanResult["removed"] = [];
  let splitMenus = 0;
  for (const line of lines) {
    const desc = norm(line.description);
    const form = norm(line.orderForm);
    const reason =
      o.orderFormExclusions.find((f) => form.startsWith(norm(f))) ? `order form ${line.orderForm}` :
      exact.has(desc) ? "exact exclusion" :
      o.partialExclusions.find((p) => desc.includes(norm(p))) ? "surplus item" : null;
    if (reason) { removed.push({ line, reason }); continue; }
    const menu = parseNumberedDishes(line.notes);
    if (menu.dishes.length < 2) { kept.push(line); continue; }
    splitMenus++;
    // A package keeps its own row (without the menu text) and the dishes become
    // its lines. A plain line is replaced by one line per dish.
    const asChild = line.isPackage
      ? { isPackage: false, packageRow: line.row, qty: line.units }
      : {};
    if (line.isPackage) kept.push({ ...line, notes: "" });
    for (const dish of menu.dishes) {
      kept.push({ ...line, ...asChild, notes: dish.section ? `${dish.section}\n${dish.number}. ${dish.text}` : `${dish.number}. ${dish.text}` });
    }
    if (menu.trailingNotes) kept.push({ ...line, ...asChild, notes: menu.trailingNotes });
  }
  return { kept, removed, splitMenus };
}

export interface Dish { number: string; text: string; section: string }

/** Numbered dishes in a custom menu's item notes, with their section headings. */
export function parseNumberedDishes(note: string): { dishes: Dish[]; trailingNotes: string } {
  const dishes: Dish[] = [];
  const trailing: string[] = [];
  let section = "";
  let current: Dish | undefined;
  let inTrailing = false;
  const sectionRe = /^(?:-?\s*CUSTOM MENU|PRE DINNER CANAPES|STARTERS.*|MAIN COURSE.*|DESSERT)\s*$/i;
  const trailingRe = /^(?:DISCUSSION POINTS.*|DIETARIES\s*)$/i;
  const numberedRe = /^\s*(\d{1,3})[.)]\s+(.+)$/;
  for (const raw of note.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (trailingRe.test(line)) inTrailing = true;
    if (inTrailing) { trailing.push(line); continue; }
    const heading = line.replace(/^[-\s]+/, "").trim();
    if (sectionRe.test(heading)) { section = heading; current = undefined; continue; }
    const m = numberedRe.exec(line);
    if (m) { current = { number: m[1], text: m[2].trim(), section }; dishes.push(current); }
    else if (current) current.text += `\n${line}`;
  }
  return { dishes, trailingNotes: trailing.join("\n") };
}

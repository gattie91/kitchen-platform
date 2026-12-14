import { describe, expect, it } from "vitest";
import { parseWorkOrders, parseDateHeading, type RawRow, type Cell } from "../src/lib/workorders/parse";
import { cleanWorkOrders, parseNumberedDishes } from "../src/lib/workorders/clean";
import { splitSections, ICC_SECTIONS, matchesKeyword, routeSections } from "../src/lib/workorders/sections";

const H = (col: number, v: Cell): RawRow => { const cells: Cell[] = Array(17).fill(null); cells[col] = v; return { cells, bold: false }; };
const D = (space: string, units: string, prep: string | null, desc: string, opts: { notes?: string; form?: string; bold?: boolean } = {}): RawRow => ({
  cells: [null, null, null, null, null, space, units, prep, desc, opts.notes ?? null, "All Final (70)", opts.form ?? "Culinary - Lunches (C3)", "0", "x", "y", null, "12:00:00"],
  bold: !!opts.bold,
});
const header: RawRow = { cells: [null, null, null, null, null, "Space Description", "Order Units", "PrepArea", "Description", "Item Notes", "Status - Event", "Order Form", "Tax Inclusive Extended Charge", "Changed By", "Changed On", "Exhibitor Booth Number", "End Time"], bold: true };

const sample: RawRow[] = [
  H(0, "Kitchen - Work Orders"), header,
  H(0, "Monday, 7 December, 2026"), H(1, "28084"), H(2, "Neural Information Processing Systems 2026"), H(3, "07:00"),
  D("Hall 1", "1", null, "Nespresso Coffee Machine Gemini CS220 Pro", { bold: true }),
  D("Hall 1", "1", null, "Complimentary Hire"),
  D("Gallery", "240", "Combo", "Sydney Eats Lunch - Monday", { bold: true }),
  D("Gallery", "1", "Larder", "Salad - Kale Salad with cannellini beans GF VE"),
  D("Gallery", "1", "Sauce", "Hot Dish - Roasted chicken, caponata"),
  D("Gallery", "1", "Pastry", "Cookies - Chef Selection"),
  D("Gallery", "2", "Other", "Chef - Saturday Rate"),
  D("Gallery", "30", "Larder", "Assorted Sandwich and Wrap Platter - Chef’s selection of sandwiches and wraps (25 PCS)"),
  D("Gallery", "1", "Other", "Trestle", { form: "Setups - FOC (S1)" }),
  H(3, "19:00"),
  D("Ballroom", "400", "Plated", "Custom - Gala Dinner", { bold: true, notes: "CUSTOM MENU_x000D_\nSTARTERS\n1. Kingfish crudo\n2) Burrata, heirloom tomato\nMAIN COURSE\n3. Beef fillet\n   red wine jus\nDIETARIES\n12 x GF" }),
];

describe("parse", () => {
  const lines = parseWorkOrders(sample);
  it("reads the hierarchy and packages", () => {
    expect(parseDateHeading("Monday, 26 October, 2026")).toBe("2026-10-26");
    const salad = lines.find((l) => l.description.startsWith("Salad"))!;
    expect(salad).toMatchObject({ date: "2026-12-07", eventId: "28084", time: "07:00", units: 1, qty: 240, prepArea: "Larder" });
    expect(salad.packageRow).toBe(lines.find((l) => l.description.startsWith("Sydney Eats"))!.row);
    const gala = lines.find((l) => l.isPackage && l.description.startsWith("Custom"))!;
    expect(gala.time).toBe("19:00");
    expect(gala.notes).not.toContain("_x000D_");
  });

  it("cleans surplus rows but keeps every dish, pastry included", () => {
    const c = cleanWorkOrders(lines);
    const descs = c.kept.map((l) => l.description);
    expect(descs).not.toContain("Nespresso Coffee Machine Gemini CS220 Pro");
    expect(descs).not.toContain("Trestle");
    expect(descs).toContain("Cookies - Chef Selection");
    expect(descs).toContain("Complimentary Hire");
    expect(c.removed.map((r) => r.reason)).toEqual(["surplus item", "order form Setups - FOC (S1)"]);
    // custom menu split into one line per dish plus dietaries
    const gala = c.kept.filter((l) => l.description === "Custom - Gala Dinner");
    expect(gala[0]).toMatchObject({ isPackage: true, notes: "" });
    expect(gala.slice(1).every((l) => !l.isPackage && l.packageRow === gala[0].row && l.qty === 400)).toBe(true);
    expect(gala.slice(1).map((l) => l.notes)).toEqual(["STARTERS\n1. Kingfish crudo", "STARTERS\n2. Burrata, heirloom tomato", "MAIN COURSE\n3. Beef fillet\nred wine jus", "DIETARIES\n12 x GF"]);
  });

  it("splits into sections and drops unwanted items from sections only", () => {
    const c = cleanWorkOrders(lines);
    const s = splitSections(c.kept, { ...ICC_SECTIONS, unwanted: ["chef", "infused botanical water"] });
    const d = (k: string) => s.sections[k].map((l) => l.description);
    expect(d("Larder")).toEqual(["Sydney Eats Lunch - Monday", "Salad - Kale Salad with cannellini beans GF VE", "Assorted Sandwich and Wrap Platter - Chef’s selection of sandwiches and wraps (25 PCS)"]);
    expect(d("Sauce")).toEqual(["Sydney Eats Lunch - Monday", "Hot Dish - Roasted chicken, caponata"]);
    expect(d("Plated")).toEqual(Array(5).fill("Custom - Gala Dinner")); // package row + 3 dishes + dietaries
    expect(s.unwantedRemoved.map((l) => l.description)).toEqual(["Cookies - Chef Selection", "Chef - Saturday Rate"]);
  });
});

describe("helpers", () => {
  it("matches unwanted keywords as whole words", () => {
    expect(matchesKeyword("Chef - Saturday Rate", "chef")).toBe(true);
    expect(matchesKeyword("Chef's selection cheese platter", "chef")).toBe(false);
    expect(matchesKeyword("Smoothie (15 Litres) x2", "smoothie (15 litres)")).toBe(true);
  });
  it("routes prep areas like the ICC script", () => {
    expect(routeSections("Combo", ICC_SECTIONS)).toEqual(["Larder", "Sauce"]);
    expect(routeSections("Plated", ICC_SECTIONS)).toEqual(["Plated"]);
    expect(routeSections("Pastry", ICC_SECTIONS)).toEqual([]);
  });
  it("parses numbered dishes", () => {
    expect(parseNumberedDishes("1. A\n2. B").dishes.map((x) => x.text)).toEqual(["A", "B"]);
    expect(parseNumberedDishes("just a note").dishes).toEqual([]);
  });
});

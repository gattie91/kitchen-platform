import { describe, expect, it } from "vitest";
import { buildOrderList } from "../src/lib/domain/orders";
import { rollup, batchesFor } from "../src/lib/domain/recipes";
import { display } from "../src/lib/domain/units";
import { sampleKitchen } from "./fixtures";

describe("order list", () => {
  const d = sampleKitchen();

  it("explodes sub recipes and totals per day with order units rounded up", () => {
    const out = buildOrderList([{ id: "p1", date: "2026-12-14", recipeCode: "RCP00004", qty: 120, basis: "portions", event: "Gala" }], d);
    expect(out.issues).toEqual([]);
    const day = out.days[0];
    const get = (c: string) => day.items.find((i) => i.code === c)!;
    expect(get("ING00021").total).toBeCloseTo(3600); // 450 g x 8 batches
    expect(get("ING00021").orderQty).toBe(4);
    expect(get("ING00020").total).toBeCloseTo(7440); // jus: 1 batch per dish batch
    expect(get("ING00020").orderQty).toBe(8);
    expect(get("ING00017").total).toBeCloseTo(960); // mirepoix 1 batch per jus batch
    expect(get("ING00017").parts[0].path).toBe("Beef Jus › Roasted Mirepoix");
    // salt is used directly and inside the puree: one total, two parts
    expect(get("ING00015").total).toBeCloseTo(8 * 15 + 8 * 5);
    expect(get("ING00015").parts).toHaveLength(2);
  });

  it("keeps days apart and merges dishes on the same day", () => {
    const out = buildOrderList([
      { id: "a", date: "2026-12-15", recipeCode: "RCP00004", qty: 60, basis: "portions" },
      { id: "b", date: "2026-12-15", recipeCode: "RCP00002", qty: 2, basis: "batches" },
      { id: "c", date: "2026-12-14", recipeCode: "RCP00003", qty: 2.7, basis: "yield" },
    ], d);
    expect(out.days.map((x) => x.date)).toEqual(["2026-12-14", "2026-12-15"]);
    const bones = out.days[1].items.find((i) => i.code === "ING00020")!;
    expect(bones.total).toBeCloseTo(930 * 4 + 930 * 2);
    expect(bones.parts).toHaveLength(2);
    expect(out.days[0].items.find((i) => i.code === "ING00014")!.total).toBeCloseTo(2700);
  });

  it("reports problems instead of guessing", () => {
    const d2 = sampleKitchen();
    d2.recipes.get("RCP00001")!.lines.push({ type: "recipe", itemCode: "RCP00002", qty: 0.1, uom: "L" });
    d2.recipes.get("RCP00003")!.lines.push({ type: "ingredient", itemCode: "ING00004", qty: 1, uom: "ml" });
    const out = buildOrderList([
      { id: "x", date: "2026-12-14", recipeCode: "RCP00004", qty: 15, basis: "portions" },
      { id: "y", date: "2026-12-14", recipeCode: "RCP00002", qty: 3, basis: "portions" },
      { id: "z", date: "2026-12-14", recipeCode: "NOPE", qty: 1, basis: "batches" },
    ], d2);
    expect(out.issues.some((s) => s.startsWith("Circular reference"))).toBe(true);
    expect(out.issues.some((s) => s.startsWith("UOM mismatch"))).toBe(true);
    expect(out.issues.some((s) => s.includes("cannot work out batches"))).toBe(true);
    expect(out.issues.some((s) => s.includes("NOPE not found"))).toBe(true);
  });
});

describe("recipes", () => {
  const d = sampleKitchen();
  it("rolls allergens and diet up through sub recipes", () => {
    const r = rollup("RCP00004", d);
    expect([...r.allergens].sort()).toEqual(["Milk", "Onion", "Sulphites"]);
    expect(r.vegetarian).toBe(false);
    expect(rollup("RCP00001", d).vegan).toBe(true);
  });
  it("works out batches from portions, batches or yield", () => {
    const r = d.recipes.get("RCP00004")!;
    expect(batchesFor(r, 120, "portions")).toBe(8);
    expect(batchesFor(r, 3, "batches")).toBe(3);
    expect(batchesFor(d.recipes.get("RCP00003")!, 2.7, "yield")).toBeCloseTo(2);
    expect(batchesFor(d.recipes.get("RCP00003")!, 10, "portions")).toBeNull();
  });
  it("displays large quantities in kg and L", () => {
    expect(display(3600, "g")).toEqual([3.6, "kg"]);
    expect(display(250, "ml")).toEqual([250, "ml"]);
    expect(display(3, "ea")).toEqual([3, "ea"]);
  });
});

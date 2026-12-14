import type { KitchenData, QtyBasis, Recipe, RecipeLine } from "./types";
import { ingredientBase, recipeBase, yieldBase } from "./units";

export interface LineCheck {
  name: string;
  base: number | null; // quantity in the item's base unit
  itemBase: string | null;
  issue: string | null;
}

/** Resolve a recipe line and check its unit against the item it points at. */
export function checkLine(ln: RecipeLine, d: KitchenData): LineCheck {
  const u = d.units.get(ln.uom);
  const base = u && ln.qty != null ? ln.qty * u.factor : null;
  let name = ln.itemCode;
  let itemBase: string | null = null;
  let found = false;
  if (ln.type === "recipe") {
    const r = d.recipes.get(ln.itemCode);
    if (r) { found = true; name = r.name; itemBase = recipeBase(r, d.units); }
  } else {
    const i = d.ingredients.get(ln.itemCode);
    if (i) { found = true; name = i.description; itemBase = ingredientBase(i, d.units); }
  }
  let issue: string | null = null;
  if (!found) issue = "not found";
  else if (ln.qty == null) issue = "no quantity";
  else if (!u) issue = `unknown unit ${ln.uom}`;
  else if (itemBase && u.base !== itemBase) issue = `UOM mismatch: ${ln.uom} vs ${itemBase}`;
  return { name, base, itemBase, issue };
}

/** Batches of a recipe needed for a quantity counted as portions, batches or yield units. */
export function batchesFor(r: Recipe, qty: number | null, basis: QtyBasis): number | null {
  if (qty == null) return null;
  if (basis === "batches") return qty;
  if (basis === "yield") return r.yieldQty ? qty / r.yieldQty : null;
  return r.portions ? qty / r.portions : null;
}

export interface Rollup {
  allergens: Set<string>;
  vegan: boolean;
  vegetarian: boolean;
  incomplete: boolean; // some ingredient has no dietary info, or is missing
  circular: boolean;
}

/** Allergens and dietary flags through every sub recipe level. */
export function rollup(code: string, d: KitchenData, seen: string[] = []): Rollup {
  const out: Rollup = { allergens: new Set(), vegan: true, vegetarian: true, incomplete: false, circular: false };
  const r = d.recipes.get(code);
  if (!r) { out.incomplete = true; return out; }
  for (const ln of r.lines) {
    if (ln.type === "recipe") {
      if (ln.itemCode === code || seen.includes(ln.itemCode)) { out.circular = true; continue; }
      const s = rollup(ln.itemCode, d, [...seen, code]);
      s.allergens.forEach((a) => out.allergens.add(a));
      out.vegan &&= s.vegan; out.vegetarian &&= s.vegetarian;
      out.incomplete ||= s.incomplete; out.circular ||= s.circular;
    } else {
      const i = d.ingredients.get(ln.itemCode);
      if (!i) { out.incomplete = true; continue; }
      i.allergens.forEach((a) => out.allergens.add(a));
      if (i.vegan !== "Y") out.vegan = false;
      if (i.vegetarian !== "Y") out.vegetarian = false;
      if (!i.vegan || !i.vegetarian) out.incomplete = true;
    }
  }
  return out;
}

export { yieldBase };

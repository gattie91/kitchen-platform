import type { BaseUom, Ingredient, KitchenData, Recipe, Unit } from "./types";

export const DEFAULT_UNITS: Unit[] = [
  { code: "g", base: "g", factor: 1 },
  { code: "kg", base: "g", factor: 1000 },
  { code: "ml", base: "ml", factor: 1 },
  { code: "L", base: "ml", factor: 1000 },
  { code: "ea", base: "ea", factor: 1 },
  { code: "dozen", base: "ea", factor: 12 },
];

export const unitMap = (units: Unit[] = DEFAULT_UNITS) => new Map(units.map((u) => [u.code, u]));

export const round = (x: number, dp: number) => {
  const f = 10 ** dp;
  return Math.round(x * f) / f;
};

/** Base unit (g, ml, ea) an ingredient is measured in, from its pack unit. */
export function ingredientBase(ing: Ingredient, units: Map<string, Unit>): BaseUom | null {
  return (ing.packUom && units.get(ing.packUom)?.base) || null;
}

/** Base units in one order unit (e.g. a 10 kg bag = 10000 g). */
export function perOrderUnit(ing: Ingredient, units: Map<string, Unit>): number | null {
  const u = ing.packUom ? units.get(ing.packUom) : undefined;
  return u && ing.packSize != null && ing.packSize > 0 ? ing.packSize * u.factor : null;
}

export function recipeBase(r: Recipe, units: Map<string, Unit>): BaseUom | null {
  return units.get(r.yieldUom)?.base ?? null;
}

/** Recipe yield in base units, 0 if unknown. */
export function yieldBase(r: Recipe, units: Map<string, Unit>): number {
  const u = units.get(r.yieldUom);
  return u && r.yieldQty != null ? r.yieldQty * u.factor : 0;
}

/** Show a base quantity the way a cook reads it: g to kg and ml to L from 1000. */
export function display(qty: number, base: string | null, forceLarge?: boolean): [number, string] {
  if (base === "g" || base === "ml") {
    const big = forceLarge === undefined ? qty >= 1000 : forceLarge;
    return big ? [round(qty / 1000, 3), base === "g" ? "kg" : "L"] : [round(qty, 1), base];
  }
  return [round(qty, 2), base || "?"];
}

export const emptyData = (): KitchenData => ({ units: unitMap(), ingredients: new Map(), recipes: new Map() });

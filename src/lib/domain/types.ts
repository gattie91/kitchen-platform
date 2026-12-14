/** Core kitchen data, keyed by human codes (ING00001, RCP00001, Birchstreet item #). */

export type BaseUom = "g" | "ml" | "ea";

export interface Unit {
  code: string; // g, kg, ml, L, ea, dozen
  base: BaseUom;
  factor: number; // multiply a qty in this unit by factor to get base units
}

export interface Ingredient {
  code: string;
  description: string;
  supplier?: string | null;
  orderUom?: string | null; // Bag, Box, Kg ...
  packSize?: number | null;
  packUom?: string | null; // unit code of packSize
  allergens: string[];
  vegan?: "Y" | "N" | "" | null;
  vegetarian?: "Y" | "N" | "" | null;
  halal?: "Y" | "N" | "" | null;
  supplierCode?: string | null;
  price?: number | null;
  ingredientsText?: string | null;
  manualAllergens?: string | null;
  status?: string | null;
  notes?: string | null;
}

export type LineType = "ingredient" | "recipe";

export interface RecipeLine {
  type: LineType;
  itemCode: string;
  qty: number | null;
  uom: string;
  note?: string | null;
}

export interface Recipe {
  code: string;
  name: string;
  type: "main" | "sub";
  category?: string | null;
  yieldQty: number | null;
  yieldUom: string;
  portions: number | null;
  lines: RecipeLine[];
}

export type QtyBasis = "portions" | "batches" | "yield";

export interface PlanLine {
  id: string;
  date: string; // YYYY-MM-DD
  recipeCode: string;
  qty: number | null;
  basis: QtyBasis;
  event?: string | null;
}

export interface KitchenData {
  units: Map<string, Unit>;
  ingredients: Map<string, Ingredient>;
  recipes: Map<string, Recipe>;
}

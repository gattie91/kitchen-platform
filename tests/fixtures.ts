import type { Ingredient, KitchenData, Recipe } from "../src/lib/domain/types";
import { unitMap } from "../src/lib/domain/units";

const ing = (code: string, description: string, packSize: number, packUom: string, orderUom: string, allergens: string[] = [], vegan: "Y" | "N" = "Y", vegetarian: "Y" | "N" = "Y"): Ingredient =>
  ({ code, description, packSize, packUom, orderUom, allergens, vegan, vegetarian });

/** The worked example from the Foundation workbook (beef fillet dish with jus and puree). */
export function sampleKitchen(): KitchenData {
  const ingredients = [
    ing("ING00004", "Butter Unsalted 5kg", 5, "kg", "Box", ["Milk"], "N"),
    ing("ING00005", "Cream Thickened 2L", 2, "L", "Bottle", ["Milk"], "N"),
    ing("ING00008", "Onion Brown", 1, "kg", "Kg", ["Onion"]),
    ing("ING00014", "Potato Desiree Peeled", 10, "kg", "Bag"),
    ing("ING00015", "Salt Table", 10, "kg", "Bag"),
    ing("ING00016", "Beef Eye Fillet", 1, "kg", "Kg", [], "N", "N"),
    ing("ING00017", "Carrot", 1, "kg", "Kg"),
    ing("ING00018", "Celery", 1, "kg", "Kg"),
    ing("ING00019", "Port Tawny Cooking 15L", 15, "L", "Each", ["Sulphites"]),
    ing("ING00020", "Beef Bones Mixed", 1, "kg", "Kg", [], "N", "N"),
    ing("ING00021", "Asparagus Green", 1, "kg", "Kg"),
  ];
  const recipes: Recipe[] = [
    { code: "RCP00001", name: "Roasted Mirepoix", type: "sub", yieldQty: 0.36, yieldUom: "kg", portions: null, lines: [
      { type: "ingredient", itemCode: "ING00017", qty: 120, uom: "g" },
      { type: "ingredient", itemCode: "ING00008", qty: 120, uom: "g" },
      { type: "ingredient", itemCode: "ING00018", qty: 120, uom: "g" }] },
    { code: "RCP00002", name: "Beef Jus", type: "sub", yieldQty: 0.3, yieldUom: "L", portions: null, lines: [
      { type: "ingredient", itemCode: "ING00020", qty: 930, uom: "g" },
      { type: "recipe", itemCode: "RCP00001", qty: 0.36, uom: "kg" },
      { type: "ingredient", itemCode: "ING00019", qty: 60, uom: "ml" }] },
    { code: "RCP00003", name: "Potato Puree", type: "sub", yieldQty: 1.35, yieldUom: "kg", portions: null, lines: [
      { type: "ingredient", itemCode: "ING00014", qty: 1.35, uom: "kg" },
      { type: "ingredient", itemCode: "ING00004", qty: 135, uom: "g" },
      { type: "ingredient", itemCode: "ING00005", qty: 135, uom: "ml" },
      { type: "ingredient", itemCode: "ING00015", qty: 5, uom: "g" }] },
    { code: "RCP00004", name: "Beef Eye Fillet, Whipped Potato & Jus", type: "main", yieldQty: 15, yieldUom: "ea", portions: 15, lines: [
      { type: "ingredient", itemCode: "ING00016", qty: 2.7, uom: "kg" },
      { type: "recipe", itemCode: "RCP00003", qty: 1.35, uom: "kg" },
      { type: "recipe", itemCode: "RCP00002", qty: 0.3, uom: "L" },
      { type: "ingredient", itemCode: "ING00021", qty: 450, uom: "g" },
      { type: "ingredient", itemCode: "ING00015", qty: 15, uom: "g" }] },
  ];
  return { units: unitMap(), ingredients: new Map(ingredients.map((i) => [i.code, i])), recipes: new Map(recipes.map((r) => [r.code, r])) };
}

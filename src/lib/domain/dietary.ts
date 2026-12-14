/**
 * Allergen and dietary logic, matching the formulas on the workbook's Ingredients tab, so the
 * app and the spreadsheet agree. Allergens come from whole-word keyword matches (the
 * Allergen_Keywords tab) on the description, the ingredients list and the manual allergen add.
 */

export const ALLERGENS = ["Gluten", "Wheat", "Rye", "Barley", "Oats", "Crustacean", "Egg", "Fish", "Mollusc", "Milk", "Peanut", "Soy", "Almond", "Brazil nut", "Cashew", "Hazelnut", "Sesame", "Macadamia", "Pecan", "Pine nut", "Pistachio", "Walnut", "Lupin", "Sulphites"] as const;
export const OTHER_FLAGS = ["Onion", "Garlic", "Other Allium"] as const;
const GLUTEN_SOURCES = ["Wheat", "Rye", "Barley", "Oats"];

export interface AllergenKeyword { keyword: string; allergen: string }

export interface DietaryInput {
  description: string;
  ingredientsText?: string | null;
  manualAllergens?: string | null;
  vegan?: string | null;
  vegetarian?: string | null;
  halal?: string | null;
}

/** The workbook's "Search Text (helper)": lower case, punctuation to spaces, spaces collapsed, padded with spaces. */
export function searchText(i: Pick<DietaryInput, "description" | "ingredientsText" | "manualAllergens">) {
  const raw = `${i.description ?? ""} ${i.ingredientsText ?? ""} ${i.manualAllergens ?? ""}`;
  const cleaned = raw.replace(/[(),;:./\-[\]&*%"\n]/g, " ").replace(/ +/g, " ").trim().toLowerCase();
  return ` ${cleaned} `;
}

/** Allergens and flags found, in column order (Gluten is set when wheat, rye, barley or oats is). */
export function detectAllergens(i: DietaryInput, keywords: AllergenKeyword[]): string[] {
  const text = searchText(i);
  const found = new Set<string>();
  for (const k of keywords) {
    const kw = k.keyword.trim().toLowerCase();
    if (kw && text.includes(` ${kw} `)) found.add(k.allergen);
  }
  if (GLUTEN_SOURCES.some((g) => found.has(g))) found.add("Gluten");
  return [...ALLERGENS, ...OTHER_FLAGS].filter((a) => found.has(a));
}

const pending = (i: DietaryInput) => !(i.ingredientsText ?? "").trim() && !(i.manualAllergens ?? "").trim();

/** "Dietary Codes": GF, DF, VE or V, or PENDING when there is no ingredients list. */
export function dietaryCodes(i: DietaryInput, allergens: string[]): string {
  if (pending(i)) return "PENDING";
  const has = (a: string) => allergens.includes(a);
  return [!has("Gluten") && "GF", !has("Milk") && i.vegan !== "Y" && "DF", i.vegan === "Y" ? "VE" : i.vegetarian === "Y" ? "V" : ""]
    .filter(Boolean).join(" ");
}

/** "Contains Statement (FSANZ)". */
export function containsStatement(i: DietaryInput, allergens: string[]): string {
  if (pending(i)) return "PENDING – add ingredient list";
  const list = ALLERGENS.filter((a) => allergens.includes(a)).map((a) => (a === "Brazil nut" ? a : a.toLowerCase()));
  return list.length ? `Contains: ${list.join(", ")}` : "";
}

/** "Dietary Check": vegan or vegetarian flags that disagree with the allergens. */
export function dietaryCheck(i: DietaryInput, allergens: string[]): string {
  const has = (...a: string[]) => a.some((x) => allergens.includes(x));
  if (i.vegan === "Y" && has("Milk", "Egg", "Fish", "Crustacean", "Mollusc")) return "Check: Vegan but animal allergen";
  if (i.vegetarian === "Y" && has("Fish", "Crustacean", "Mollusc")) return "Check: Vegetarian but seafood";
  if (i.vegan === "Y" && i.vegetarian === "N") return "Check: Vegan but not Vegetarian";
  return "";
}

/** "Missing Info (dietary may be incorrect)", without the nutrition part. */
export function missingInfo(i: DietaryInput): string[] {
  const out: string[] = [];
  if (pending(i)) out.push("Ingredients list");
  if (!i.vegan) out.push("Vegan Y/N");
  if (!i.vegetarian) out.push("Vegetarian Y/N");
  if (!i.halal) out.push("Halal Y/N");
  return out;
}

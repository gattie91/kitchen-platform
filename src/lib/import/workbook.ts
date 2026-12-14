/**
 * Imports the Excel "Foundation" workbook (Ingredients, Recipes, Recipe_Lines, Equipment,
 * Recipe_Equipment, Catalogue, Production_Plan tabs) into a kitchen, and optionally the
 * Unwanted Items list from the Momentus workbook. Rows are matched on their codes, so it
 * is safe to run again. Works with a signed-in editor's client (row level security applies)
 * or a service role client.
 */
import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { detectAllergens, type AllergenKeyword } from "../domain/dietary";

export type V = string | number | boolean | Date | null;
export const val = (c: ExcelJS.Cell): V => {
  const v = c.value;
  if (v == null) return null;
  if (typeof v === "object" && !(v instanceof Date)) {
    if ("result" in v) return (v.result as V) ?? null;
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v) return String(v.text);
    return null;
  }
  return v as V;
};
export const s = (v: V) => (v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());
const n = (v: V) => { const t = s(v); return t === "" || isNaN(Number(t)) ? null : Number(t); };
/** A code from its own column, or from the "CODE | name" pick list when the formula has no saved value. */
export const code = (r: Record<string, V>, codeKey: string, pickKey: string) => s(r[codeKey]) || s(r[pickKey]).split(" | ")[0].trim();
const yn = (v: V) => { const t = s(v).toUpperCase(); return t === "Y" || t === "N" ? t : ""; };

/** Rows of a sheet as objects keyed by the header row. */
export function table(ws: ExcelJS.Worksheet, headerRow = 1): Record<string, V>[] {
  const head = ws.getRow(headerRow);
  const names: string[] = [];
  head.eachCell({ includeEmpty: true }, (c, i) => { names[i] = s(val(c)); });
  const out: Record<string, V>[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const o: Record<string, V> = {};
    names.forEach((name, i) => { if (name) o[name] = val(row.getCell(i)); });
    out.push(o);
  }
  return out;
}

export interface ImportSummary { keywords: number; ingredients: number; recipes: number; lines: number; equipment: number; catalogue: number; plan: number; skipped: string[] }

export async function importWorkbook(sb: SupabaseClient, orgId: string, workbook: ArrayBuffer | Buffer, momentus?: ArrayBuffer | Buffer): Promise<ImportSummary> {
  async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>) {
    const { data, error } = await p;
    if (error) throw new Error(error.message);
    return data;
  }
  async function upsertAll(tableName: string, rows: object[], onConflict: string) {
    for (let i = 0; i < rows.length; i += 500) await must(sb.from(tableName).upsert(rows.slice(i, i + 500), { onConflict }));
  }

  const skipped: string[] = [];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(workbook as ArrayBuffer);
  const sheet = (name: string) => { const ws = wb.getWorksheet(name); if (!ws) throw new Error(`The workbook has no ${name} tab.`); return ws; };

  // Allergen keywords (the workbook's Allergen_Keywords tab), replaced as a whole list
  const kwSheet = wb.getWorksheet("Allergen_Keywords");
  let keywords: AllergenKeyword[] = [];
  if (kwSheet) {
    const seen = new Set<string>();
    const rows: { org_id: string; keyword: string; allergen: string; note: string | null }[] = [];
    kwSheet.eachRow((row, i) => {
      if (i === 1) return;
      const keyword = s(val(row.getCell(1))), allergen = s(val(row.getCell(2)));
      const key = `${keyword.toLowerCase()}|${allergen}`;
      if (!keyword || !allergen || seen.has(key)) return;
      seen.add(key);
      rows.push({ org_id: orgId, keyword, allergen, note: s(val(row.getCell(3))) || null });
    });
    keywords = rows;
    await must(sb.from("allergen_keywords").delete().eq("org_id", orgId));
    if (rows.length) await upsertAll("allergen_keywords", rows, "org_id,keyword,allergen");
  } else {
    skipped.push("No Allergen_Keywords tab: allergens were read from the X columns instead.");
  }

  // Ingredients
  const codeOf = (r: Record<string, V>) => s(r["Ingredient Code (Birchstreet Item #)"] ?? r["Ingredient Code"]);
  const ings = table(sheet("Ingredients")).filter((r) => codeOf(r) && s(r["Ingredient Description"]));
  await upsertAll("ingredients", ings.map((r) => {
    const base = {
      description: s(r["Ingredient Description"]), ingredientsText: s(r["Ingredients"]) || null, manualAllergens: s(r["Manual Allergen Add"]) || null,
    };
    return {
      org_id: orgId, code: codeOf(r), description: base.description,
      supplier: s(r["Supplier"]) || null, supplier_code: s(r["Supplier Code"]) || null, price: n(r["Supplier Listed Price"]),
      ingredients_text: base.ingredientsText, manual_allergens: base.manualAllergens,
      allergens: keywords.length ? detectAllergens(base, keywords) : ALLERGEN_COLUMNS.filter((a) => s(r[a]).toUpperCase() === "X"),
      vegan: yn(r["Vegan"]), vegetarian: yn(r["Vegetarian"]), halal: yn(r["Halal"]),
      order_uom: s(r["Order UOM"]) || null, pack_size: n(r["Pack Size"]), pack_uom: s(r["Pack UOM"]) || null,
      status: s(r["Status"]) || "Active", notes: s(r["Notes"]) || null,
    };
  }), "org_id,code");

  // Recipes
  const recs = table(sheet("Recipes")).filter((r) => s(r["Recipe Code"]) && s(r["Recipe Name"]));
  await upsertAll("recipes", recs.map((r) => ({
    org_id: orgId, code: s(r["Recipe Code"]), name: s(r["Recipe Name"]), type: recipeType(r["Recipe Type"]), category: s(r["Category"]) || null,
    yield_qty: n(r["Yield Qty"]), yield_uom: s(r["Yield UOM (Recipe UOM)"]) || "kg", portions: n(r["Portions per Recipe"]),
    method: s(r["Method"]) || null, critical_info: s(r["Critical Information"]) || null, service_process: s(r["Service Process (reheat / service)"]) || null,
    status: s(r["Status"]).toLowerCase() === "inactive" ? "inactive" : "active", notes: s(r["Notes"]) || null,
  })), "org_id,code");

  const idMap = async (t: string) => new Map(((await must(sb.from(t).select("id,code").eq("org_id", orgId).limit(20000))) as { id: string; code: string }[]).map((x) => [x.code, x.id]));
  const ingId = await idMap("ingredients");
  const recId = await idMap("recipes");

  // Recipe lines: replace the lines of every imported recipe
  const lines = table(sheet("Recipe_Lines"))
    .map((r): Record<string, V> => ({ ...r, "Recipe Code": code(r, "Recipe Code", "Recipe (pick)"), "Item Code": code(r, "Item Code", "Item (pick – type to search)") }))
    .filter((r) => r["Recipe Code"] && r["Item Code"]);
  const seq = new Map<string, number>();
  const lineRows = lines.flatMap((r) => {
    const recipe = recId.get(s(r["Recipe Code"]));
    const isSub = s(r["Item Type"]) === "Sub Recipe";
    const item = (isSub ? recId : ingId).get(s(r["Item Code"]));
    if (!recipe || !item) { skipped.push(`Skipped line ${s(r["Recipe Code"])} → ${s(r["Item Code"])} (not found)`); return []; }
    const k = s(r["Recipe Code"]);
    seq.set(k, (seq.get(k) ?? -1) + 1);
    return [{ org_id: orgId, recipe_id: recipe, seq: seq.get(k)!, ingredient_id: isSub ? null : item, sub_recipe_id: isSub ? item : null, qty: n(r["Prep Qty"]), uom: s(r["Prep UOM"]) || "g", note: s(r["Prep Note"]) || null }];
  });
  const touched = [...new Set(lineRows.map((l) => l.recipe_id))];
  for (let i = 0; i < touched.length; i += 200) await must(sb.from("recipe_lines").delete().in("recipe_id", touched.slice(i, i + 200)));
  for (let i = 0; i < lineRows.length; i += 500) await must(sb.from("recipe_lines").insert(lineRows.slice(i, i + 500)));

  // Equipment
  const eq = table(sheet("Equipment")).filter((r) => s(r["Equipment Code"]) && s(r["Equipment Item Description"]));
  await upsertAll("equipment", eq.map((r) => ({
    org_id: orgId, code: s(r["Equipment Code"]), description: s(r["Equipment Item Description"]), category: s(r["Category"]) || null,
    location: s(r["Storage Location"]) || null, stock: n(r["Total Stock Qty"]), minimum: n(r["Minimum Required"]),
    status: s(r["Status"]).toLowerCase() || "active", notes: s(r["Notes"]) || null,
  })), "org_id,code");
  const eqId = await idMap("equipment");
  const re = table(sheet("Recipe_Equipment")).flatMap((r) => {
    const recipe = recId.get(code(r, "Recipe Code", "Recipe (pick)")), equipment = eqId.get(code(r, "Equipment Code", "Equipment (pick – type to search)"));
    return recipe && equipment ? [{ org_id: orgId, recipe_id: recipe, equipment_id: equipment, qty: n(r["Qty Required"]) ?? 1, note: s(r["Note"]) || null }] : [];
  });
  await upsertAll("recipe_equipment", re, "recipe_id,equipment_id");

  // Catalogue (Item # kept as text)
  const cat = table(sheet("Catalogue")).filter((r) => s(r["Item #"]));
  await upsertAll("catalogue_items", cat.map((r) => ({
    org_id: orgId, item_no: s(r["Item #"]), name: s(r["Product name"]), long_desc: s(r["Long desc"]) || null, brand: s(r["Brand name"]) || null,
    price_uom: s(r["Price UOM"]) || null, price: n(r["Current price"]), active: s(r["Active"]).toLowerCase() !== "no", order_uom: s(r["Order UOM (from Price UOM)"]) || null,
  })), "org_id,item_no");

  // Production plan (header on row 5); manual lines only, added once
  const plan = table(sheet("Production_Plan"), 5)
    .map((r): Record<string, V> => ({ ...r, "Recipe Code": code(r, "Recipe Code", "Recipe (pick – type to search)") }))
    .filter((r) => r["Prep Date"] && r["Recipe Code"]);
  const existing = (await must(sb.from("plan_lines").select("id").eq("org_id", orgId).limit(1))) as unknown[];
  if (existing.length === 0) {
    const basis = (v: V) => (s(v) === "Batches" ? "batches" : s(v) === "Yield UOM" ? "yield" : "portions");
    const rows = plan.flatMap((r) => {
      const recipe = recId.get(s(r["Recipe Code"]));
      return recipe ? [{ org_id: orgId, prep_date: s(r["Prep Date"]), recipe_id: recipe, qty: n(r["Qty Required"]), basis: basis(r["Qty Basis"]), event: s(r["Event / Notes"]) || null }] : [];
    });
    if (rows.length) await must(sb.from("plan_lines").insert(rows));
  }

  if (momentus) {
    const mw = new ExcelJS.Workbook();
    await mw.xlsx.load(momentus as ArrayBuffer);
    const ws = mw.getWorksheet("Unwanted Items");
    const unwanted: string[] = [];
    ws?.eachRow((row, i) => { if (i > 1) { const t = s(val(row.getCell(1))); if (t) unwanted.push(t); } });
    await must(sb.from("wo_settings").upsert({ org_id: orgId, unwanted: [...new Set(unwanted)] }));
  }

  return { keywords: keywords.length, ingredients: ings.length, recipes: recs.length, lines: lineRows.length, equipment: eq.length, catalogue: cat.length, plan: plan.length, skipped };
}

const ALLERGEN_COLUMNS = ["Gluten", "Wheat", "Rye", "Barley", "Oats", "Crustacean", "Egg", "Fish", "Mollusc", "Milk", "Peanut", "Soy", "Almond", "Brazil nut", "Cashew", "Hazelnut", "Sesame", "Macadamia", "Pecan", "Pine nut", "Pistachio", "Walnut", "Lupin", "Sulphites", "Onion", "Garlic", "Other Allium"];
const recipeType = (v: V) => (s(v).toLowerCase().startsWith("main") ? "main" : "sub");


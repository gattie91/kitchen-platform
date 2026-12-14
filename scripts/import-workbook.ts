/**
 * One-off import of the Excel "Foundation" workbook into a kitchen.
 *
 *   npx tsx scripts/import-workbook.ts --workbook "Foundation v8.xlsx" --org icc-sydney --name "ICC Sydney" --owner you@example.com \
 *     [--momentus "Momentus Export - Larder.xlsx"] [--dry-run]
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Creates the kitchen if it does not
 * exist, makes --owner its owner (they must have signed in once, or be invited in Supabase Auth),
 * and upserts ingredients, recipes (with lines), equipment, catalogue and the production plan.
 * --momentus also loads the Unwanted Items list into the work order settings.
 * Safe to run again: rows are matched on their codes.
 */
import ExcelJS from "exceljs";
import { createClient } from "@supabase/supabase-js";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({ options: { workbook: { type: "string" }, org: { type: "string" }, name: { type: "string" }, owner: { type: "string" }, momentus: { type: "string" }, "dry-run": { type: "boolean" } } });
if (!args.workbook || !args.org) throw new Error("Usage: --workbook <file.xlsx> --org <slug> [--name <name>] [--owner <email>] [--momentus <file.xlsx>]");

const sb = args["dry-run"] ? (null as never) : createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

type V = string | number | boolean | Date | null;
const val = (c: ExcelJS.Cell): V => {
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
const s = (v: V) => (v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());
const n = (v: V) => { const t = s(v); return t === "" || isNaN(Number(t)) ? null : Number(t); };
/** A code from its own column, or from the "CODE | name" pick list when the formula has no saved value. */
const code = (r: Record<string, V>, codeKey: string, pickKey: string) => s(r[codeKey]) || s(r[pickKey]).split(" | ")[0].trim();
const yn = (v: V) => { const t = s(v).toUpperCase(); return t === "Y" || t === "N" ? t : ""; };

/** Rows of a sheet as objects keyed by the header row. */
function table(ws: ExcelJS.Worksheet, headerRow = 1): Record<string, V>[] {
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

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>) {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}
async function upsertAll(tableName: string, rows: object[], onConflict: string) {
  for (let i = 0; i < rows.length; i += 500) await must(sb.from(tableName).upsert(rows.slice(i, i + 500), { onConflict }));
}

const ALLERGENS = ["Gluten", "Wheat", "Rye", "Barley", "Oats", "Crustacean", "Egg", "Fish", "Mollusc", "Milk", "Peanut", "Soy", "Almond", "Brazil nut", "Cashew", "Hazelnut", "Sesame", "Macadamia", "Pecan", "Pine nut", "Pistachio", "Walnut", "Lupin", "Sulphites", "Onion", "Garlic", "Other Allium"];
const recipeType = (v: V) => (s(v).toLowerCase().startsWith("main") ? "main" : "sub");

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(args.workbook!);
  const sheet = (name: string) => { const ws = wb.getWorksheet(name); if (!ws) throw new Error(`Tab ${name} not found`); return ws; };

  if (args["dry-run"]) {
    const count = (name: string, key: string, header = 1, pick = "") => table(sheet(name), header).filter((r) => (pick ? code(r, key, pick) : s(r[key]))).length;
    console.log({
      ingredients: count("Ingredients", "Ingredient Description"), recipes: count("Recipes", "Recipe Name"), lines: count("Recipe_Lines", "Item Code", 1, "Item (pick – type to search)"),
      equipment: count("Equipment", "Equipment Item Description"), recipeEquipment: count("Recipe_Equipment", "Equipment Code", 1, "Equipment (pick – type to search)"),
      catalogue: count("Catalogue", "Item #"), plan: count("Production_Plan", "Recipe Code", 5, "Recipe (pick – type to search)"),
    });
    return;
  }

  // Kitchen and owner
  let org = (await must(sb.from("orgs").select("id").eq("slug", args.org!).maybeSingle())) as { id: string } | null;
  if (!org) org = (await must(sb.from("orgs").insert({ slug: args.org, name: args.name ?? args.org }).select("id").single())) as { id: string };
  const orgId = org.id;
  if (args.owner) {
    const { data } = await sb.auth.admin.listUsers({ perPage: 1000 });
    const user = data.users.find((u) => u.email?.toLowerCase() === args.owner!.toLowerCase());
    if (user) await must(sb.from("org_members").upsert({ org_id: orgId, user_id: user.id, role: "owner" }));
    else console.warn(`No user ${args.owner} yet: invite them in Supabase Auth, then run again to make them owner.`);
  }

  // Ingredients
  const ings = table(sheet("Ingredients")).filter((r) => s(r["Ingredient Code (Birchstreet Item #)"]) && s(r["Ingredient Description"]));
  await upsertAll("ingredients", ings.map((r) => ({
    org_id: orgId, code: s(r["Ingredient Code (Birchstreet Item #)"]), description: s(r["Ingredient Description"]),
    supplier: s(r["Supplier"]) || null, supplier_code: s(r["Supplier Code"]) || null, price: n(r["Supplier Listed Price"]),
    ingredients_text: s(r["Ingredients"]) || null, allergens: ALLERGENS.filter((a) => s(r[a]).toUpperCase() === "X"),
    vegan: yn(r["Vegan"]), vegetarian: yn(r["Vegetarian"]), halal: yn(r["Halal"]),
    order_uom: s(r["Order UOM"]) || null, pack_size: n(r["Pack Size"]), pack_uom: s(r["Pack UOM"]) || null,
  })), "org_id,code");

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
    if (!recipe || !item) { console.warn(`Skipped line ${s(r["Recipe Code"])} → ${s(r["Item Code"])} (not found)`); return []; }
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

  // Work order settings from the Momentus workbook
  if (args.momentus) {
    const mw = new ExcelJS.Workbook();
    await mw.xlsx.readFile(args.momentus);
    const ws = mw.getWorksheet("Unwanted Items");
    const unwanted: string[] = [];
    ws?.eachRow((row, i) => { if (i > 1) { const t = s(val(row.getCell(1))); if (t) unwanted.push(t); } });
    await must(sb.from("wo_settings").upsert({ org_id: orgId, unwanted: [...new Set(unwanted)] }));
  }

  console.log(`Imported into ${args.org}: ${ings.length} ingredients, ${recs.length} recipes, ${lineRows.length} lines, ${eq.length} equipment, ${cat.length} catalogue items, ${plan.length} plan rows.`);
}

main().catch((e) => { console.error(e); process.exit(1); });

/**
 * One-off import of the Excel "Foundation" workbook into a kitchen, from the command line.
 * (Owners can also do this in the app: Settings > Import workbook.)
 *
 *   npx tsx scripts/import-workbook.ts --workbook "Foundation v8.xlsx" --org icc-sydney --name "ICC Sydney" --owner you@example.com \
 *     [--momentus "Momentus Export - Larder.xlsx"] [--dry-run]
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Creates the kitchen if it does not
 * exist and makes --owner its owner (they must already exist in Supabase Auth).
 */
import ExcelJS from "exceljs";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { importWorkbook, table, code, s } from "../src/lib/import/workbook";

const { values: args } = parseArgs({ options: { workbook: { type: "string" }, org: { type: "string" }, name: { type: "string" }, owner: { type: "string" }, momentus: { type: "string" }, "dry-run": { type: "boolean" } } });
if (!args.workbook || !args.org) throw new Error("Usage: --workbook <file.xlsx> --org <slug> [--name <name>] [--owner <email>] [--momentus <file.xlsx>] [--dry-run]");

async function main() {
  if (args["dry-run"]) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(args.workbook!);
    const count = (name: string, key: string, header = 1, pick = "") => table(wb.getWorksheet(name)!, header).filter((r) => (pick ? code(r, key, pick) : s(r[key]))).length;
    console.log({
      ingredients: count("Ingredients", "Ingredient Description"), recipes: count("Recipes", "Recipe Name"),
      lines: count("Recipe_Lines", "Item Code", 1, "Item (pick – type to search)"), equipment: count("Equipment", "Equipment Item Description"),
      recipeEquipment: count("Recipe_Equipment", "Equipment Code", 1, "Equipment (pick – type to search)"),
      catalogue: count("Catalogue", "Item #"), plan: count("Production_Plan", "Recipe Code", 5, "Recipe (pick – type to search)"),
    });
    return;
  }
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  let { data: org } = await sb.from("orgs").select("id").eq("slug", args.org!).maybeSingle();
  if (!org) {
    const res = await sb.from("orgs").insert({ slug: args.org, name: args.name ?? args.org }).select("id").single();
    if (res.error) throw new Error(res.error.message);
    org = res.data;
    await sb.from("wo_settings").insert({ org_id: org.id });
  }
  if (args.owner) {
    const { data } = await sb.auth.admin.listUsers({ perPage: 1000 });
    const user = data.users.find((u) => u.email?.toLowerCase() === args.owner!.toLowerCase());
    if (user) await sb.from("org_members").upsert({ org_id: org.id, user_id: user.id, role: "owner" });
    else console.warn(`No user ${args.owner} yet: invite them in Supabase Auth, then run again to make them owner.`);
  }
  const summary = await importWorkbook(sb, org.id, readFileSync(args.workbook!), args.momentus ? readFileSync(args.momentus) : undefined);
  console.log(`Imported into ${args.org}:`, summary);
}

main().catch((e) => { console.error(e); process.exit(1); });

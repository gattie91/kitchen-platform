"use server";
import { revalidatePath } from "next/cache";
import { getOrg, loadKitchen, loadKeywords } from "@/lib/data";
import { detectAllergens } from "@/lib/domain/dietary";
import { supabase } from "@/lib/supabase/server";
import type { QtyBasis } from "@/lib/domain/types";

async function editor(slug: string) {
  const org = await getOrg(slug);
  if (org.role === "viewer") throw new Error("You have view-only access to this kitchen.");
  return { org, sb: await supabase() };
}
const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

// ---------- production plan ----------
export async function addPlanLine(slug: string, date: string) {
  const { org, sb } = await editor(slug);
  fail((await sb.from("plan_lines").insert({ org_id: org.id, prep_date: date, basis: "portions" })).error);
  revalidatePath(`/k/${slug}`, "layout");
}

export async function updatePlanLine(slug: string, id: string, patch: { date?: string; recipeCode?: string; qty?: number | null; basis?: QtyBasis; event?: string }) {
  const { org, sb } = await editor(slug);
  const row: Record<string, unknown> = {};
  if (patch.date !== undefined) row.prep_date = patch.date;
  if (patch.qty !== undefined) row.qty = patch.qty;
  if (patch.basis !== undefined) row.basis = patch.basis;
  if (patch.event !== undefined) row.event = patch.event;
  if (patch.recipeCode !== undefined) {
    const { data } = await sb.from("recipes").select("id").eq("org_id", org.id).eq("code", patch.recipeCode).maybeSingle();
    row.recipe_id = data?.id ?? null;
  }
  fail((await sb.from("plan_lines").update(row).eq("org_id", org.id).eq("id", id)).error);
  revalidatePath(`/k/${slug}`, "layout");
}

export async function deletePlanLine(slug: string, id: string) {
  const { org, sb } = await editor(slug);
  fail((await sb.from("plan_lines").delete().eq("org_id", org.id).eq("id", id)).error);
  revalidatePath(`/k/${slug}`, "layout");
}

// ---------- recipes ----------
export interface RecipeInput {
  code: string; name: string; type: "main" | "sub"; category: string; yieldQty: number | null; yieldUom: string; portions: number | null;
  method: string; criticalInfo: string; serviceProcess: string; status: "active" | "inactive";
  lines: { type: "ingredient" | "recipe"; itemCode: string; qty: number | null; uom: string; note: string }[];
}

export async function saveRecipe(slug: string, input: RecipeInput) {
  const { org, sb } = await editor(slug);
  if (!input.code.trim() || !input.name.trim()) throw new Error("A recipe needs a code and a name.");
  const { data: rec, error } = await sb.from("recipes").upsert({
    org_id: org.id, code: input.code.trim(), name: input.name.trim(), type: input.type, category: input.category || null,
    yield_qty: input.yieldQty, yield_uom: input.yieldUom, portions: input.portions, method: input.method || null,
    critical_info: input.criticalInfo || null, service_process: input.serviceProcess || null, status: input.status, updated_at: new Date().toISOString(),
  }, { onConflict: "org_id,code" }).select("id").single();
  fail(error);
  const codes = (t: "ingredient" | "recipe") => input.lines.filter((l) => l.type === t && l.itemCode).map((l) => l.itemCode);
  const [ings, recs] = await Promise.all([
    sb.from("ingredients").select("id,code").eq("org_id", org.id).in("code", codes("ingredient")),
    sb.from("recipes").select("id,code").eq("org_id", org.id).in("code", codes("recipe")),
  ]);
  const ingId = new Map((ings.data ?? []).map((x) => [x.code, x.id]));
  const recId = new Map((recs.data ?? []).map((x) => [x.code, x.id]));
  const lines = input.lines.filter((l) => l.itemCode).map((l, seq) => {
    const id = l.type === "recipe" ? recId.get(l.itemCode) : ingId.get(l.itemCode);
    if (!id) throw new Error(`Line ${seq + 1}: ${l.itemCode} not found.`);
    if (l.type === "recipe" && id === rec!.id) throw new Error("A recipe can't contain itself.");
    return { org_id: org.id, recipe_id: rec!.id, seq, ingredient_id: l.type === "ingredient" ? id : null, sub_recipe_id: l.type === "recipe" ? id : null, qty: l.qty, uom: l.uom, note: l.note || null };
  });
  fail((await sb.from("recipe_lines").delete().eq("recipe_id", rec!.id)).error);
  if (lines.length) fail((await sb.from("recipe_lines").insert(lines)).error);
  revalidatePath(`/k/${slug}`, "layout");
  return input.code.trim();
}

// ---------- ingredients ----------
export interface IngredientInput {
  code: string; description: string; supplier: string; supplierCode: string; price: number | null; orderUom: string; packSize: number | null; packUom: string;
  allergens: string[]; vegan: string; vegetarian: string; halal: string; ingredientsText: string; manualAllergens: string; status: string; notes: string;
}

/** Saves an ingredient. Allergens are worked out from the kitchen's keyword list, as in the workbook. Returns an error message, or null. */
export async function saveIngredient(slug: string, input: IngredientInput): Promise<string | null> {
  try {
    const { org, sb } = await editor(slug);
    if (!input.code.trim() || !input.description.trim()) return "An ingredient needs an item # and a description.";
    const { keywords } = await loadKeywords(org.id);
    const allergens = keywords.length ? detectAllergens(input, keywords) : input.allergens;
    const { error } = await sb.from("ingredients").upsert({
      org_id: org.id, code: input.code.trim(), description: input.description.trim(), supplier: input.supplier || null,
      supplier_code: input.supplierCode || null, price: input.price, order_uom: input.orderUom || null, pack_size: input.packSize,
      pack_uom: input.packUom || null, allergens, vegan: input.vegan, vegetarian: input.vegetarian, halal: input.halal,
      ingredients_text: input.ingredientsText.trim() || null, manual_allergens: input.manualAllergens.trim() || null,
      status: input.status || "Active", notes: input.notes.trim() || null, updated_at: new Date().toISOString(),
    }, { onConflict: "org_id,code" });
    if (error) return error.message;
    revalidatePath(`/k/${slug}`, "layout");
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Every ingredient in the shape the workbook write-back needs. */
export async function ingredientsForWorkbook(slug: string) {
  const org = await getOrg(slug);
  const { ingredients } = await loadKitchen(org.id);
  return [...ingredients.values()].map((i) => ({
    code: i.code, description: i.description, supplier: i.supplier ?? "", supplierCode: i.supplierCode ?? "", price: i.price ?? null,
    ingredientsText: i.ingredientsText ?? "", manualAllergens: i.manualAllergens ?? "", vegan: i.vegan ?? "", vegetarian: i.vegetarian ?? "",
    halal: i.halal ?? "", orderUom: i.orderUom ?? "", packSize: i.packSize ?? null, packUom: i.packUom ?? "", status: i.status ?? "", notes: i.notes ?? "",
  }));
}

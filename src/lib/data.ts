import { cache } from "react";
import { redirect } from "next/navigation";
import { supabase } from "./supabase/server";
import type { Ingredient, KitchenData, PlanLine, QtyBasis, Recipe, Unit } from "./domain/types";

export interface Org { id: string; name: string; slug: string; role: "owner" | "editor" | "viewer" }

export const getOrg = cache(async (slug: string): Promise<Org> => {
  const sb = await supabase();
  const { data: user } = await sb.auth.getUser();
  if (!user.user) redirect("/login");
  const { data: org, error } = await sb.from("orgs").select("id,name,slug").eq("slug", slug).maybeSingle();
  if (error) redirect(`/?error=${encodeURIComponent(`Could not open "${slug}": ${error.message}`)}`);
  if (!org) redirect(`/?error=${encodeURIComponent(`You are not a member of the kitchen "${slug}" (signed in as ${user.user.email}).`)}`);
  const { data: member } = await sb.from("org_members").select("role").eq("org_id", org.id).eq("user_id", user.user.id).maybeSingle();
  return { id: org.id, name: org.name, slug: org.slug, role: (member?.role as Org["role"]) ?? "viewer" };
});

type Row = Record<string, unknown>;
const n = (v: unknown) => (v == null ? null : Number(v));

/** Loads units, ingredients and recipes (with lines) into the shapes the domain logic uses. */
export const loadKitchen = cache(async (orgId: string) => {
  const sb = await supabase();
  const [u, i, r, l] = await Promise.all([
    sb.from("units").select("*"),
    sb.from("ingredients").select("*").eq("org_id", orgId).order("description").limit(10000),
    sb.from("recipes").select("*").eq("org_id", orgId).order("name").limit(10000),
    sb.from("recipe_lines").select("*").eq("org_id", orgId).order("seq").limit(50000),
  ]);
  for (const res of [u, i, r, l]) if (res.error) throw new Error(res.error.message);
  const units = new Map<string, Unit>((u.data as Row[]).map((x) => [String(x.code), { code: String(x.code), base: x.base as Unit["base"], factor: Number(x.factor) }]));
  const ingById = new Map<string, string>();
  const ingredients = new Map<string, Ingredient & { id: string }>();
  for (const x of i.data as Row[]) {
    ingById.set(String(x.id), String(x.code));
    ingredients.set(String(x.code), {
      id: String(x.id), code: String(x.code), description: String(x.description), supplier: x.supplier as string | null,
      orderUom: x.order_uom as string | null, packSize: n(x.pack_size), packUom: x.pack_uom as string | null,
      allergens: (x.allergens as string[]) ?? [], supplierCode: x.supplier_code as string | null, price: n(x.price),
      ingredientsText: x.ingredients_text as string | null, manualAllergens: (x.manual_allergens as string | null) ?? null,
      status: (x.status as string | null) ?? "Active", notes: (x.notes as string | null) ?? null, vegan: x.vegan as Ingredient["vegan"], vegetarian: x.vegetarian as Ingredient["vegetarian"], halal: x.halal as Ingredient["halal"],
    });
  }
  const recById = new Map<string, string>();
  const recipes = new Map<string, Recipe & { id: string; extra: Row }>();
  for (const x of r.data as Row[]) {
    recById.set(String(x.id), String(x.code));
    recipes.set(String(x.code), {
      id: String(x.id), code: String(x.code), name: String(x.name), type: x.type as Recipe["type"], category: x.category as string | null,
      yieldQty: n(x.yield_qty), yieldUom: String(x.yield_uom), portions: n(x.portions), lines: [], extra: x,
    });
  }
  for (const x of l.data as Row[]) {
    const owner = recipes.get(recById.get(String(x.recipe_id)) ?? "");
    if (!owner) continue;
    const sub = x.sub_recipe_id ? recById.get(String(x.sub_recipe_id)) : undefined;
    owner.lines.push({
      type: sub ? "recipe" : "ingredient",
      itemCode: sub ?? ingById.get(String(x.ingredient_id)) ?? "?",
      qty: n(x.qty), uom: String(x.uom), note: x.note as string | null,
    });
  }
  const data: KitchenData = { units, ingredients, recipes };
  return { data, ingredients, recipes };
});

export async function loadPlan(orgId: string, from?: string, to?: string) {
  const sb = await supabase();
  let q = sb.from("plan_lines").select("id,prep_date,qty,basis,event,source,recipes(code)").eq("org_id", orgId).order("prep_date").limit(5000);
  if (from) q = q.gte("prep_date", from);
  if (to) q = q.lte("prep_date", to);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data as Row[]).map((x): PlanLine & { source: string } => ({
    id: String(x.id), date: String(x.prep_date), recipeCode: (x.recipes as { code: string } | null)?.code ?? "",
    qty: n(x.qty), basis: x.basis as QtyBasis, event: x.event as string | null, source: String(x.source),
  }));
}

/** The kitchen's allergen keyword list (from the workbook's Allergen_Keywords tab). */
export const loadKeywords = cache(async (orgId: string) => {
  const sb = await supabase();
  const { data, error } = await sb.from("allergen_keywords").select("keyword,allergen").eq("org_id", orgId).limit(5000);
  if (error) return { keywords: [], error: error.message };
  return { keywords: (data ?? []) as { keyword: string; allergen: string }[], error: null };
});

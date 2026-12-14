"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getOrg } from "@/lib/data";
import { supabase } from "@/lib/supabase/server";
import { readExport } from "@/lib/workorders/xlsx";
import { parseWorkOrders } from "@/lib/workorders/parse";
import { cleanWorkOrders, norm } from "@/lib/workorders/clean";
import { splitSections, ICC_SECTIONS, type SectionConfig } from "@/lib/workorders/sections";

async function editor(slug: string) {
  const org = await getOrg(slug);
  if (org.role === "viewer") throw new Error("You have view-only access to this kitchen.");
  return { org, sb: await supabase() };
}

/** Upload a Momentus export: clean it, split it into sections and keep it as an import. */
export async function importWorkOrders(slug: string, form: FormData) {
  const { org, sb } = await editor(slug);
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a Momentus export (.xlsx) first.");

  const { data: settings } = await sb.from("wo_settings").select("*").eq("org_id", org.id).maybeSingle();
  const cfg: SectionConfig = { ...(settings?.sections ?? ICC_SECTIONS), unwanted: settings?.unwanted ?? [] };

  const rows = await readExport(Buffer.from(await file.arrayBuffer()));
  const lines = parseWorkOrders(rows);
  const cleaned = cleanWorkOrders(lines, {
    exactExclusions: settings?.exact_exclusions ?? [],
    ...(settings?.partial_exclusions ? { partialExclusions: settings.partial_exclusions } : {}),
    ...(settings?.order_form_exclusions ? { orderFormExclusions: settings.order_form_exclusions } : {}),
  });
  const split = splitSections(cleaned.kept, cfg);

  // Which sections each kept line landed in (a line object can sit in several).
  const sectionsOf = new Map<object, string[]>();
  for (const [name, list] of Object.entries(split.sections)) for (const l of list) sectionsOf.set(l, [...(sectionsOf.get(l) ?? []), name]);
  const unwanted = new Set<object>(split.unwantedRemoved);

  const dates = lines.map((l) => l.date).filter(Boolean).sort() as string[];
  const { data: imp, error } = await sb.from("wo_imports").insert({
    org_id: org.id, filename: file.name, first_date: dates[0] ?? null, last_date: dates[dates.length - 1] ?? null,
    summary: { lines: lines.length, kept: cleaned.kept.length, removed: cleaned.removed.length, unwanted: split.unwantedRemoved.length, splitMenus: cleaned.splitMenus,
      sections: Object.fromEntries(Object.entries(split.sections).map(([k, v]) => [k, v.length])) },
  }).select("id").single();
  if (error) throw new Error(error.message);

  const toRow = (l: (typeof lines)[number], removed: string | null) => ({
    org_id: org.id, import_id: imp.id, row_no: l.row, prep_date: l.date, event_id: l.eventId, event_name: l.eventName, service_time: l.time,
    space: l.space, units: l.units, prep_area: l.prepArea, description: l.description, notes: l.notes, status: l.status, order_form: l.orderForm,
    charge: l.charge, end_time: l.endTime, is_package: l.isPackage, package_row: l.packageRow, qty: l.qty,
    sections: sectionsOf.get(l) ?? [], removed_reason: removed ?? (unwanted.has(l) ? "unwanted item" : null),
  });
  const all = [...cleaned.kept.map((l) => toRow(l, null)), ...cleaned.removed.map((r) => toRow(r.line, r.reason))];
  for (let i = 0; i < all.length; i += 500) {
    const res = await sb.from("wo_lines").insert(all.slice(i, i + 500));
    if (res.error) throw new Error(res.error.message);
  }
  revalidatePath(`/k/${slug}/work-orders`);
  redirect(`/k/${slug}/work-orders?import=${imp.id}`);
}

/** Remember which recipe a Momentus menu item makes. */
export async function linkDish(slug: string, description: string, recipeCode: string) {
  const { org, sb } = await editor(slug);
  const key = norm(description);
  if (!recipeCode) {
    await sb.from("momentus_dish_links").delete().eq("org_id", org.id).eq("description_key", key);
  } else {
    const { data: r } = await sb.from("recipes").select("id").eq("org_id", org.id).eq("code", recipeCode).maybeSingle();
    if (!r) throw new Error(`Recipe ${recipeCode} not found.`);
    const res = await sb.from("momentus_dish_links").upsert({ org_id: org.id, description_key: key, recipe_id: r.id });
    if (res.error) throw new Error(res.error.message);
  }
  revalidatePath(`/k/${slug}/work-orders`);
}

/** Put every linked dish in an import onto the production plan (replacing what this import added before). */
export async function addImportToPlan(slug: string, importId: string) {
  const { org, sb } = await editor(slug);
  const [{ data: lines }, { data: links }] = await Promise.all([
    sb.from("wo_lines").select("id,prep_date,description,qty,event_name,space,service_time,removed_reason").eq("org_id", org.id).eq("import_id", importId).is("removed_reason", null).limit(20000),
    sb.from("momentus_dish_links").select("description_key,recipe_id").eq("org_id", org.id).limit(20000),
  ]);
  const link = new Map((links ?? []).map((l) => [l.description_key, l.recipe_id]));
  const ids = (lines ?? []).map((l) => l.id);
  for (let i = 0; i < ids.length; i += 500) {
    await sb.from("plan_lines").delete().eq("org_id", org.id).eq("source", "momentus").in("wo_line_id", ids.slice(i, i + 500));
  }
  const rows = (lines ?? []).filter((l) => l.prep_date && link.has(norm(l.description ?? ""))).map((l) => ({
    org_id: org.id, prep_date: l.prep_date, recipe_id: link.get(norm(l.description ?? "")), qty: l.qty, basis: "portions",
    event: [l.event_name, l.space, l.service_time].filter(Boolean).join(" · "), source: "momentus", wo_line_id: l.id,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const res = await sb.from("plan_lines").insert(rows.slice(i, i + 500));
    if (res.error) throw new Error(res.error.message);
  }
  revalidatePath(`/k/${slug}`, "layout");
  redirect(`/k/${slug}/plan`);
}

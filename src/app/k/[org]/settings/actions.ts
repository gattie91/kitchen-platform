"use server";
import { revalidatePath } from "next/cache";
import { getOrg } from "@/lib/data";
import { supabase } from "@/lib/supabase/server";

const lines = (v: FormDataEntryValue | null) => [...new Set(String(v ?? "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean))];

export async function saveWorkOrderSettings(slug: string, form: FormData) {
  const org = await getOrg(slug);
  if (org.role === "viewer") throw new Error("View-only access.");
  const sb = await supabase();
  const { error } = await sb.from("wo_settings").upsert({ org_id: org.id, unwanted: lines(form.get("unwanted")), exact_exclusions: lines(form.get("exact")) });
  if (error) throw new Error(error.message);
  revalidatePath(`/k/${slug}/settings`);
}

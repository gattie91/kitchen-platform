"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getOrg } from "@/lib/data";
import { supabase } from "@/lib/supabase/server";

const lines = (v: FormDataEntryValue | null) => [...new Set(String(v ?? "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean))];

export async function saveWorkOrderSettings(slug: string, form: FormData) {
  const org = await getOrg(slug);
  const back = (q: string) => redirect(`/k/${slug}/settings?${q}#rules`);
  if (org.role === "viewer") back(`error=${encodeURIComponent("You have view-only access.")}`);
  const sb = await supabase();
  const { error } = await sb.from("wo_settings").upsert({ org_id: org.id, unwanted: lines(form.get("unwanted")), exact_exclusions: lines(form.get("exact")) });
  if (error) back(`error=${encodeURIComponent(`Rules were not saved: ${error.message}`)}`);
  revalidatePath(`/k/${slug}/settings`);
  back(`saved=${Date.now()}`);
}

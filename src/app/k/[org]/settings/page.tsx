import { getOrg } from "@/lib/data";
import { supabase } from "@/lib/supabase/server";
import ImportWorkbook from "./import";
import { saveWorkOrderSettings } from "./actions";
import SaveButton from "./save-button";

export default async function Settings({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { org: slug } = await params;
  const { saved, error } = await searchParams;
  const org = await getOrg(slug);
  const sb = await supabase();
  const { data: wo } = await sb.from("wo_settings").select("unwanted,exact_exclusions").eq("org_id", org.id).maybeSingle();
  if (org.role === "viewer") return <p>Only owners and editors can change settings.</p>;
  return (
    <>
      <h2>Settings</h2>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Import the Excel workbook</h3>
        <p className="note">Loads ingredients, recipes, equipment, the supplier catalogue and the production plan from the Foundation workbook. Optionally add the Momentus workbook to load its Unwanted Items list. Safe to run again: rows are matched on their codes.</p>
        <ImportWorkbook orgId={org.id} />
      </div>
      <form id="rules" action={saveWorkOrderSettings.bind(null, slug)} className="card">
        <h3 style={{ marginTop: 0 }}>Work order import rules</h3>
        {saved && <p role="status" style={{ color: "green" }}>Rules saved.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <label>Unwanted items, one per line (left out of the Larder, Sauce and Plated sections; whole words)<textarea name="unwanted" rows={12} defaultValue={(wo?.unwanted ?? []).join("\n")} /></label>
        <label style={{ marginTop: 12 }}>Exact descriptions to remove when cleaning, one per line<textarea name="exact" rows={5} defaultValue={(wo?.exact_exclusions ?? []).join("\n")} /></label>
        <div className="bar" style={{ marginTop: 12 }}><SaveButton /></div>
      </form>
    </>
  );
}

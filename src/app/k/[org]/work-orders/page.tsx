import { getOrg, loadKitchen } from "@/lib/data";
import { supabase } from "@/lib/supabase/server";
import { norm } from "@/lib/workorders/clean";
import { addImportToPlan, importWorkOrders } from "./actions";
import DishLink from "./link";

type Line = {
  id: string; row_no: number; prep_date: string | null; event_id: string; event_name: string; service_time: string; space: string;
  units: number | null; qty: number | null; prep_area: string; description: string; notes: string; is_package: boolean; sections: string[]; removed_reason: string | null;
};

export default async function WorkOrders({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ import?: string; section?: string }> }) {
  const { org: slug } = await params;
  const sp = await searchParams;
  const org = await getOrg(slug);
  const sb = await supabase();
  const { data: imports } = await sb.from("wo_imports").select("id,filename,uploaded_at,first_date,last_date,summary").eq("org_id", org.id).order("uploaded_at", { ascending: false }).limit(20);
  const current = imports?.find((i) => i.id === sp.import) ?? imports?.[0];
  const sections = Object.keys((current?.summary as { sections?: Record<string, number> })?.sections ?? {});
  const section = sp.section ?? sections[0] ?? "";

  let lines: Line[] = [];
  if (current && section) {
    const res = await sb.from("wo_lines").select("*").eq("import_id", current.id).contains("sections", [section]).order("row_no").limit(20000);
    lines = (res.data ?? []) as Line[];
  }
  const [{ recipes }, { data: links }] = await Promise.all([loadKitchen(org.id), sb.from("momentus_dish_links").select("description_key,recipes(code)").eq("org_id", org.id).limit(20000)]);
  const linkOf = new Map((links ?? []).map((l) => [l.description_key, (l.recipes as unknown as { code: string } | null)?.code ?? ""]));
  const recipeOptions = [...recipes.values()].map((r) => ({ code: r.code, name: r.name }));
  const canEdit = org.role !== "viewer";

  let lastHead = "";
  return (
    <>
      <h2>Momentus work orders</h2>
      {canEdit && (
        <form action={importWorkOrders.bind(null, slug)} className="card bar">
          <label className="grow">Kitchen work order export (.xlsx, straight from Momentus)<input type="file" name="file" accept=".xlsx" required /></label>
          <button className="p">Import</button>
        </form>
      )}
      {!current && <p className="mute">No imports yet.</p>}
      {current && (
        <>
          <form className="bar">
            <label className="grow">Import<select name="import" defaultValue={current.id}>{imports!.map((i) => <option key={i.id} value={i.id}>{i.filename} · {i.first_date} to {i.last_date}</option>)}</select></label>
            <label>Section<select name="section" defaultValue={section}>{sections.map((s) => <option key={s}>{s}</option>)}</select></label>
            <button>Show</button>
          </form>
          <p className="note">
            {(() => { const s = current.summary as Record<string, number>; return `${s.lines} lines read, ${s.removed} surplus rows removed, ${s.unwanted} unwanted items left out of the sections.`; })()}
            {" "}Link each dish to its recipe once; every later import uses the same link.
          </p>
          {canEdit && <form action={addImportToPlan.bind(null, slug, current.id)} className="bar"><button className="p">Add linked dishes to the production plan</button></form>}
          <div className="scroll">
            <table>
              <thead><tr><th>Space</th><th className="n">Qty</th><th>Description</th><th>Notes</th><th>Recipe</th></tr></thead>
              <tbody>
                {lines.flatMap((l) => {
                  const head = `${l.prep_date}|${l.event_id}|${l.service_time}`;
                  const out = [];
                  if (head !== lastHead) {
                    lastHead = head;
                    out.push(<tr key={`h-${l.id}`}><td colSpan={5} className="day" style={{ borderRadius: 0, fontSize: 15 }}>{l.prep_date} · {l.event_name} ({l.event_id}) · {l.service_time}</td></tr>);
                  }
                  out.push(
                    <tr key={l.id} className={l.is_package ? "pkg" : undefined}>
                      <td>{l.space}</td>
                      <td className="n">{l.qty ?? ""}</td>
                      <td>{l.description}</td>
                      <td className="pre note">{l.notes}</td>
                      <td>{!l.is_package && <DishLink slug={slug} description={l.description} current={linkOf.get(norm(l.description)) ?? ""} recipes={recipeOptions} disabled={!canEdit} />}</td>
                    </tr>,
                  );
                  return out;
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

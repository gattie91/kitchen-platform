"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { browserSupabase } from "@/lib/supabase/client";

/** Reads the workbook in the browser (large files never pass through the server) and saves it as the signed-in user. */
export default function ImportWorkbook({ orgId }: { orgId: string }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function run(form: FormData) {
    const wb = form.get("workbook");
    const mo = form.get("momentus");
    if (!(wb instanceof File) || wb.size === 0) { setStatus("Choose the Foundation workbook first."); return; }
    setBusy(true);
    setStatus("Reading the workbook…");
    try {
      const { importWorkbook } = await import("@/lib/import/workbook");
      const sum = await importWorkbook(browserSupabase(), orgId, await wb.arrayBuffer(), mo instanceof File && mo.size ? await mo.arrayBuffer() : undefined);
      setStatus(`Imported ${sum.keywords} allergen keywords, ${sum.ingredients} ingredients, ${sum.recipes} recipes (${sum.lines} lines), ${sum.equipment} equipment, ${sum.catalogue} catalogue items and ${sum.plan} plan lines.${sum.skipped.length ? ` Notes: ${sum.skipped.join("; ")}` : ""}`);
      router.refresh();
    } catch (e) {
      setStatus(`Import stopped: ${(e as Error).message}`);
    } finally { setBusy(false); }
  }
  return (
    <form action={run}>
      <div className="grid">
        <label>Foundation workbook (.xlsx)<input type="file" name="workbook" accept=".xlsx" required /></label>
        <label>Momentus workbook, optional (.xlsx)<input type="file" name="momentus" accept=".xlsx" /></label>
      </div>
      <div className="bar" style={{ marginTop: 12 }}><button className="p" disabled={busy}>{busy ? "Importing…" : "Import"}</button><span className="note" role="status">{status}</span></div>
    </form>
  );
}

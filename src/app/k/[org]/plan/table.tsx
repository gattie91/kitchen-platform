"use client";
import { useTransition, useState } from "react";
import { addPlanLine, deletePlanLine, updatePlanLine } from "../actions";
import type { QtyBasis } from "@/lib/domain/types";

type Row = { id: string; date: string; recipeLabel: string; qty: number | null; basis: QtyBasis; event?: string | null; source: string; batches: number | null };

export default function PlanTable({ slug, rows, recipes, readOnly }: { slug: string; rows: Row[]; recipes: string[]; readOnly: boolean }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const run = (f: () => Promise<unknown>) => start(async () => { setErr(""); try { await f(); } catch (e) { setErr((e as Error).message); } });
  const today = new Date().toLocaleDateString("en-CA");
  return (
    <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
      <datalist id="dl-rec">{recipes.map((r) => <option key={r} value={r} />)}</datalist>
      <div className="scroll">
        <table>
          <thead><tr><th>Prep date</th><th>Recipe</th><th className="n">Qty</th><th>Counts</th><th>Event / notes</th><th className="n">Batches</th><th /></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><input type="date" defaultValue={p.date} onChange={(e) => e.target.value && run(() => updatePlanLine(slug, p.id, { date: e.target.value }))} aria-label="Prep date" /></td>
                <td><input list="dl-rec" defaultValue={p.recipeLabel} onBlur={(e) => e.target.value !== p.recipeLabel && run(() => updatePlanLine(slug, p.id, { recipeCode: e.target.value.split(" | ")[0].trim() }))} style={{ minWidth: 260 }} aria-label="Recipe" /></td>
                <td><input type="number" step="any" defaultValue={p.qty ?? ""} onBlur={(e) => run(() => updatePlanLine(slug, p.id, { qty: e.target.value === "" ? null : Number(e.target.value) }))} style={{ width: 90 }} aria-label="Quantity" /></td>
                <td><select defaultValue={p.basis} onChange={(e) => run(() => updatePlanLine(slug, p.id, { basis: e.target.value as QtyBasis }))} aria-label="Counts"><option value="portions">Portions</option><option value="batches">Batches</option><option value="yield">Yield unit</option></select></td>
                <td><input defaultValue={p.event ?? ""} onBlur={(e) => e.target.value !== (p.event ?? "") && run(() => updatePlanLine(slug, p.id, { event: e.target.value }))} aria-label="Event" /></td>
                <td className="n">{p.batches != null ? Math.round(p.batches * 100) / 100 : <span className="warn">check</span>}</td>
                <td><button className="x" aria-label="Remove line" onClick={() => run(() => deletePlanLine(slug, p.id))}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="bar" style={{ marginTop: 10 }}>
        <button className="p" onClick={() => run(() => addPlanLine(slug, today))} disabled={pending}>Add plan line</button>
        <a href={`/k/${slug}/orders`}>See the order list →</a>
        <span className="warn" role="status">{err}</span>
      </div>
    </fieldset>
  );
}

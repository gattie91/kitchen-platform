"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveRecipe, type RecipeInput } from "../../actions";

type Options = { ingredients: { code: string; name: string; base: string }[]; recipes: { code: string; name: string; uom: string }[]; units: string[] };
type Line = RecipeInput["lines"][number];

const num = (v: string) => (v.trim() === "" || isNaN(Number(v)) ? null : Number(v));

export default function RecipeEditor({ slug, initial, isNew, options, readOnly }: { slug: string; initial: RecipeInput; isNew: boolean; options: Options; readOnly: boolean }) {
  const [r, setR] = useState<RecipeInput>(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof RecipeInput>(k: K, v: RecipeInput[K]) => setR((x) => ({ ...x, [k]: v }));
  const setLine = (i: number, patch: Partial<Line>) => setR((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const label = (l: Line) => {
    const o = l.type === "recipe" ? options.recipes.find((x) => x.code === l.itemCode) : options.ingredients.find((x) => x.code === l.itemCode);
    return l.itemCode ? `${l.itemCode} | ${o?.name ?? "not found"}` : "";
  };
  const pick = (i: number, l: Line, value: string) => {
    const code = value.split(" | ")[0].trim();
    const patch: Partial<Line> = { itemCode: code };
    if (l.type === "recipe") { const o = options.recipes.find((x) => x.code === code); if (o) patch.uom = o.uom; }
    else { const o = options.ingredients.find((x) => x.code === code); if (o?.base) patch.uom = o.base; }
    setLine(i, patch);
  };
  const save = () => start(async () => {
    setMsg("");
    try {
      const code = await saveRecipe(slug, r);
      setMsg("Saved");
      if (isNew) router.push(`/k/${slug}/recipes/${encodeURIComponent(code)}`); else router.refresh();
    } catch (e) { setMsg((e as Error).message); }
  });

  return (
    <div>
      <fieldset disabled={readOnly || pending} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="card grid">
          <label>Code<input value={r.code} readOnly={!isNew} onChange={(e) => set("code", e.target.value)} /></label>
          <label>Name<input value={r.name} onChange={(e) => set("name", e.target.value)} /></label>
          <label>Type<select value={r.type} onChange={(e) => set("type", e.target.value as RecipeInput["type"])}><option value="main">Main recipe</option><option value="sub">Sub recipe</option></select></label>
          <label>Category<input value={r.category} onChange={(e) => set("category", e.target.value)} /></label>
          <label>Yield qty<input type="number" step="any" value={r.yieldQty ?? ""} onChange={(e) => set("yieldQty", num(e.target.value))} /></label>
          <label>Yield unit<select value={r.yieldUom} onChange={(e) => set("yieldUom", e.target.value)}>{options.units.map((u) => <option key={u}>{u}</option>)}</select></label>
          <label>Portions per recipe<input type="number" step="any" value={r.portions ?? ""} onChange={(e) => set("portions", num(e.target.value))} /></label>
          <label>Status<select value={r.status} onChange={(e) => set("status", e.target.value as RecipeInput["status"])}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        </div>
        <h3>Lines</h3>
        <datalist id="dl-ing">{options.ingredients.map((o) => <option key={o.code} value={`${o.code} | ${o.name}`} />)}</datalist>
        <datalist id="dl-rec">{options.recipes.filter((o) => o.code !== r.code).map((o) => <option key={o.code} value={`${o.code} | ${o.name}`} />)}</datalist>
        <div className="scroll">
          <table>
            <thead><tr><th>Type</th><th>Item</th><th className="n">Qty</th><th>Unit</th><th>Note</th><th /></tr></thead>
            <tbody>
              {r.lines.map((l, i) => (
                <tr key={i}>
                  <td><select value={l.type} onChange={(e) => setLine(i, { type: e.target.value as Line["type"], itemCode: "" })} aria-label="Line type"><option value="ingredient">Ingredient</option><option value="recipe">Sub recipe</option></select></td>
                  <td><input key={`${l.type}-${l.itemCode}`} list={l.type === "recipe" ? "dl-rec" : "dl-ing"} defaultValue={label(l)} onBlur={(e) => pick(i, l, e.target.value)} style={{ minWidth: 220 }} aria-label="Item" /></td>
                  <td><input type="number" step="any" value={l.qty ?? ""} onChange={(e) => setLine(i, { qty: num(e.target.value) })} style={{ width: 90 }} aria-label="Quantity" /></td>
                  <td><select value={l.uom} onChange={(e) => setLine(i, { uom: e.target.value })} aria-label="Unit">{options.units.map((u) => <option key={u}>{u}</option>)}</select></td>
                  <td><input value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} aria-label="Note" /></td>
                  <td><button type="button" className="x" aria-label="Remove line" onClick={() => setR((x) => ({ ...x, lines: x.lines.filter((_, j) => j !== i) }))}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="bar" style={{ marginTop: 8 }}><button type="button" onClick={() => setR((x) => ({ ...x, lines: [...x.lines, { type: "ingredient", itemCode: "", qty: null, uom: "g", note: "" }] }))}>Add line</button></div>
        <h3>Method</h3>
        <textarea value={r.method} onChange={(e) => set("method", e.target.value)} />
        <div className="grid" style={{ marginTop: 12 }}>
          <label>Critical information<textarea value={r.criticalInfo} onChange={(e) => set("criticalInfo", e.target.value)} /></label>
          <label>Service process<textarea value={r.serviceProcess} onChange={(e) => set("serviceProcess", e.target.value)} /></label>
        </div>
      </fieldset>
      {!readOnly && <div className="bar" style={{ marginTop: 14 }}><button className="p" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save recipe"}</button><span className="note" role="status">{msg}</span></div>}
    </div>
  );
}

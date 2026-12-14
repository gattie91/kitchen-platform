"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveIngredient, type IngredientInput } from "../actions";

export default function IngredientForm({ slug, isNew, initial, units, allergens }: { slug: string; isNew: boolean; initial: IngredientInput; units: string[]; allergens: string[] }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof IngredientInput>(k: K, val: IngredientInput[K]) => setV((x) => ({ ...x, [k]: val }));
  const yn = (k: "vegan" | "vegetarian" | "halal", label: string) => (
    <label>{label}<select value={v[k]} onChange={(e) => set(k, e.target.value)}><option value="" /><option>Y</option><option>N</option></select></label>
  );
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{isNew ? "New ingredient" : v.description}</h3>
      <div className="grid">
        <label>Item # (supplier code)<input value={v.code} readOnly={!isNew} onChange={(e) => set("code", e.target.value)} /></label>
        <label>Description<input value={v.description} onChange={(e) => set("description", e.target.value)} /></label>
        <label>Supplier<input value={v.supplier} onChange={(e) => set("supplier", e.target.value)} /></label>
        <label>Order unit<input value={v.orderUom} onChange={(e) => set("orderUom", e.target.value)} placeholder="Bag, Box, Kg" /></label>
        <label>Pack size<input type="number" step="any" value={v.packSize ?? ""} onChange={(e) => set("packSize", e.target.value === "" ? null : Number(e.target.value))} /></label>
        <label>Pack unit<select value={v.packUom} onChange={(e) => set("packUom", e.target.value)}>{units.map((u) => <option key={u}>{u}</option>)}</select></label>
        {yn("vegan", "Vegan")}{yn("vegetarian", "Vegetarian")}{yn("halal", "Halal")}
      </div>
      <p className="note">Allergens and flags</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px" }}>
        {allergens.map((a) => (
          <label key={a} style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--ink)", fontSize: 14 }}>
            <input type="checkbox" style={{ width: "auto", minHeight: 0 }} checked={v.allergens.includes(a)} onChange={(e) => set("allergens", e.target.checked ? [...v.allergens, a] : v.allergens.filter((x) => x !== a))} />{a}
          </label>
        ))}
      </div>
      <div className="bar" style={{ marginTop: 14 }}>
        <button className="p" disabled={pending} onClick={() => start(async () => {
          try { await saveIngredient(slug, v); router.push(`/k/${slug}/ingredients`); router.refresh(); } catch (e) { setMsg((e as Error).message); }
        })}>{pending ? "Saving…" : "Save ingredient"}</button>
        <a className="btn" href={`/k/${slug}/ingredients`}>Cancel</a>
        <span className="warn" role="status">{msg}</span>
      </div>
    </div>
  );
}

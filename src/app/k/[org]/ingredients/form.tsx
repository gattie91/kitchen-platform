"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveIngredient, type IngredientInput } from "../actions";
import { containsStatement, detectAllergens, dietaryCheck, dietaryCodes, missingInfo, type AllergenKeyword } from "@/lib/domain/dietary";

export default function IngredientForm({ slug, isNew, initial, units, allergens, keywords, back }: {
  slug: string; isNew: boolean; initial: IngredientInput; units: string[]; allergens: string[]; keywords: AllergenKeyword[]; back: string;
}) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof IngredientInput>(k: K, val: IngredientInput[K]) => setV((x) => ({ ...x, [k]: val }));
  const auto = keywords.length > 0;
  const found = useMemo(() => (auto ? detectAllergens(v, keywords) : v.allergens), [auto, v, keywords]);
  const check = dietaryCheck(v, found);
  const missing = missingInfo(v);
  const yn = (k: "vegan" | "vegetarian" | "halal", label: string) => (
    <label>{label}<select value={v[k]} onChange={(e) => set(k, e.target.value)}><option value="">Not set</option><option>Y</option><option>N</option></select></label>
  );
  const num = (k: "price" | "packSize", label: string) => (
    <label>{label}<input type="number" step="any" value={v[k] ?? ""} onChange={(e) => set(k, e.target.value === "" ? null : Number(e.target.value))} /></label>
  );
  const text = (k: "code" | "description" | "supplier" | "supplierCode" | "orderUom", label: string, extra: object = {}) => (
    <label>{label}<input value={v[k]} onChange={(e) => set(k, e.target.value)} {...extra} /></label>
  );
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{isNew ? "New ingredient" : v.description}</h3>
      <div className="grid">
        {text("code", "Item # (Birchstreet)", { readOnly: !isNew })}
        {text("description", "Description")}
        {text("supplier", "Supplier")}
        {text("supplierCode", "Supplier code")}
        {num("price", "Supplier listed price ($)")}
        {text("orderUom", "Order unit", { placeholder: "Bag, Box, Kg" })}
        {num("packSize", "Pack size")}
        <label>Pack unit<select value={v.packUom} onChange={(e) => set("packUom", e.target.value)}>{units.map((u) => <option key={u}>{u}</option>)}</select></label>
        {yn("vegan", "Vegan")}{yn("vegetarian", "Vegetarian")}{yn("halal", "Halal")}
        <label>Status<select value={v.status} onChange={(e) => set("status", e.target.value)}><option>Active</option><option>Inactive</option></select></label>
      </div>
      <label style={{ marginTop: 12 }}>Ingredients (from the label or spec sheet)<textarea rows={3} value={v.ingredientsText} onChange={(e) => set("ingredientsText", e.target.value)} /></label>
      <label style={{ marginTop: 12 }}>Manual allergen add (words to add, for example &quot;may contain sesame&quot;)<input value={v.manualAllergens} onChange={(e) => set("manualAllergens", e.target.value)} /></label>
      <label style={{ marginTop: 12 }}>Notes<input value={v.notes} onChange={(e) => set("notes", e.target.value)} /></label>

      <p className="note" style={{ marginTop: 14 }}>{auto ? "Allergens found from the keyword list (updates as you type)" : "Allergens and flags"}</p>
      {auto ? (
        <p>{found.length ? found.map((a) => <span className="chip" key={a}>{a}</span>) : <span className="mute">None found</span>}</p>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px" }}>
          {allergens.map((a) => (
            <label key={a} style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--ink)", fontSize: 14 }}>
              <input type="checkbox" style={{ width: "auto", minHeight: 0 }} checked={v.allergens.includes(a)} onChange={(e) => set("allergens", e.target.checked ? [...v.allergens, a] : v.allergens.filter((x) => x !== a))} />{a}
            </label>
          ))}
        </div>
      )}
      <p className="note">Dietary codes: <b>{dietaryCodes(v, found) || "none"}</b>. {containsStatement(v, found)}</p>
      {(missing.length > 0 || check) && <p className="warn">{[missing.length ? `Missing: ${missing.join(", ")}` : "", check].filter(Boolean).join(". ")}</p>}

      <div className="bar" style={{ marginTop: 14 }}>
        <button className="p" disabled={pending} onClick={() => start(async () => {
          setMsg("");
          const err = await saveIngredient(slug, v);
          if (err) { setMsg(err); return; }
          router.push(back);
          router.refresh();
        })}>{pending ? "Saving…" : "Save ingredient"}</button>
        <a className="btn" href={back}>Cancel</a>
        <span className="warn" role="status">{msg}</span>
      </div>
    </div>
  );
}

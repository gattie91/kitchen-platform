import { getOrg, loadKitchen, loadKeywords } from "@/lib/data";
import { supabase } from "@/lib/supabase/server";
import { ALLERGENS, OTHER_FLAGS, detectAllergens, dietaryCheck, dietaryCodes, missingInfo } from "@/lib/domain/dietary";
import type { IngredientInput } from "../actions";
import IngredientForm from "./form";
import WorkbookExport from "./export";

const EMPTY: IngredientInput = {
  code: "", description: "", supplier: "", supplierCode: "", price: null, orderUom: "", packSize: null, packUom: "g", allergens: [],
  vegan: "", vegetarian: "", halal: "", ingredientsText: "", manualAllergens: "", status: "Active", notes: "",
};

export default async function Ingredients({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ q?: string; edit?: string; from?: string; show?: string }> }) {
  const { org: slug } = await params;
  const { q = "", edit, from, show } = await searchParams;
  const org = await getOrg(slug);
  const [{ ingredients, data }, kw] = await Promise.all([loadKitchen(org.id), loadKeywords(org.id)]);
  const keywords = kw.keywords;

  const rows = [...ingredients.values()].map((i) => {
    const allergens = keywords.length ? detectAllergens(i, keywords) : i.allergens;
    const problems = [...missingInfo(i), dietaryCheck(i, allergens)].filter(Boolean);
    return { i, allergens, codes: dietaryCodes(i, allergens), problems };
  });
  const attention = rows.filter((r) => r.problems.length).length;
  const mode = show === "all" || show === "attention" ? show : attention ? "attention" : "all";
  const query = q.toLowerCase();
  const list = rows
    .filter((r) => mode === "all" || r.problems.length)
    .filter((r) => !query || `${r.i.code} ${r.i.description} ${r.i.supplier ?? ""}`.toLowerCase().includes(query));

  let initial: IngredientInput | undefined;
  let isNew = false;
  const current = edit && edit !== "new" ? ingredients.get(edit) : undefined;
  if (current) {
    initial = {
      ...EMPTY, code: current.code, description: current.description, supplier: current.supplier ?? "", supplierCode: current.supplierCode ?? "",
      price: current.price ?? null, orderUom: current.orderUom ?? "", packSize: current.packSize ?? null, packUom: current.packUom ?? "g",
      allergens: current.allergens, vegan: current.vegan ?? "", vegetarian: current.vegetarian ?? "", halal: current.halal ?? "",
      ingredientsText: current.ingredientsText ?? "", manualAllergens: current.manualAllergens ?? "", status: current.status ?? "Active", notes: current.notes ?? "",
    };
  }
  if (edit === "new") { isNew = true; initial = EMPTY; }
  if (from) {
    // Start a new ingredient from a catalogue item
    const sb = await supabase();
    const { data: c } = await sb.from("catalogue_items").select("item_no,name,order_uom").eq("org_id", org.id).eq("item_no", from).maybeSingle();
    if (c) { isNew = true; initial = { ...EMPTY, code: c.item_no, description: c.name, orderUom: c.order_uom ?? "" }; }
  }
  const keep = (extra: Record<string, string>) => `?${new URLSearchParams({ ...(q ? { q } : {}), show: mode, ...extra })}`;

  return (
    <>
      <h2>Ingredients</h2>
      {kw.error && <p className="warn" role="alert">The allergen keyword list could not be loaded ({kw.error}). Run the fourth setup file in Supabase, then import the workbook again.</p>}
      {!kw.error && !keywords.length && <p className="warn">No allergen keyword list yet. Import the workbook on Settings to load its Allergen_Keywords tab, so allergens are worked out the same way as in Excel.</p>}
      {initial && org.role !== "viewer" && (
        <IngredientForm key={initial.code || "new"} slug={slug} isNew={isNew} units={[...data.units.keys()]} allergens={[...ALLERGENS, ...OTHER_FLAGS]} keywords={keywords} initial={initial} back={keep({})} />
      )}
      <div className="bar">
        <a className="btn" aria-current={mode === "attention" ? "page" : undefined} href={keep({ show: "attention" })}>Needs attention ({attention})</a>
        <a className="btn" aria-current={mode === "all" ? "page" : undefined} href={keep({ show: "all" })}>All ({rows.length})</a>
        <form className="bar grow" style={{ margin: 0 }}>
          <input type="hidden" name="show" value={mode} />
          <input className="grow" type="search" name="q" defaultValue={q} placeholder="Search ingredients" aria-label="Search ingredients" />
          <button>Search</button>
        </form>
        {org.role !== "viewer" && <a className="btn p" href={keep({ edit: "new" })}>New ingredient</a>}
      </div>
      <table>
        <thead><tr><th>Item #</th><th>Ingredient</th><th>Allergens</th><th>Dietary codes</th><th>VE / V / Halal</th><th>Needs</th></tr></thead>
        <tbody>
          {list.map(({ i, allergens, codes, problems }) => (
            <tr key={i.code}>
              <td>{i.code}</td>
              <td><a href={keep({ edit: i.code })}><b>{i.description}</b></a>{i.status && i.status !== "Active" ? <span className="mute"> ({i.status})</span> : null}</td>
              <td>{allergens.map((a) => <span className="chip" key={a}>{a}</span>)}</td>
              <td>{codes === "PENDING" ? <span className="warn">PENDING</span> : codes}</td>
              <td>{i.vegan || "–"} / {i.vegetarian || "–"} / {i.halal || "–"}</td>
              <td className="warn">{problems.join(", ")}</td>
            </tr>
          ))}
          {!list.length && <tr><td colSpan={6} className="mute">{mode === "attention" ? "Every ingredient has its dietary details filled in." : "No ingredients found."}</td></tr>}
        </tbody>
      </table>
      {org.role !== "viewer" && <WorkbookExport slug={slug} />}
    </>
  );
}

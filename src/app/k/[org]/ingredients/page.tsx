import { getOrg, loadKitchen } from "@/lib/data";
import { supabase } from "@/lib/supabase/server";
import IngredientForm from "./form";

const ALLERGENS = ["Gluten", "Wheat", "Rye", "Barley", "Oats", "Crustacean", "Egg", "Fish", "Mollusc", "Milk", "Peanut", "Soy", "Almond", "Brazil nut", "Cashew", "Hazelnut", "Sesame", "Macadamia", "Pecan", "Pine nut", "Pistachio", "Walnut", "Lupin", "Sulphites", "Onion", "Garlic", "Other Allium"];

export default async function Ingredients({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ q?: string; edit?: string; from?: string }> }) {
  const { org: slug } = await params;
  const { q = "", edit, from } = await searchParams;
  const org = await getOrg(slug);
  const { ingredients, data } = await loadKitchen(org.id);
  const query = q.toLowerCase();
  const list = [...ingredients.values()].filter((i) => !query || `${i.code} ${i.description} ${i.supplier ?? ""}`.toLowerCase().includes(query));

  type Editing = { code: string; description: string; supplier?: string | null; orderUom?: string | null; packSize?: number | null; packUom?: string | null; allergens: string[]; vegan?: string | null; vegetarian?: string | null; halal?: string | null };
  let editing: Editing | undefined = edit && edit !== "new" ? ingredients.get(edit) : undefined;
  let isNew = false;
  if (edit === "new") { isNew = true; editing = { code: "", description: "", allergens: [], packUom: "g" }; }
  if (from) {
    // Start a new ingredient from a catalogue item
    const sb = await supabase();
    const { data: c } = await sb.from("catalogue_items").select("item_no,name,order_uom").eq("org_id", org.id).eq("item_no", from).maybeSingle();
    if (c) { isNew = true; editing = { code: c.item_no, description: c.name, orderUom: c.order_uom, allergens: [], packUom: "g" }; }
  }

  return (
    <>
      <h2>Ingredients</h2>
      {editing && org.role !== "viewer" && (
        <IngredientForm slug={slug} isNew={isNew} units={[...data.units.keys()]} allergens={ALLERGENS} initial={{
          code: editing.code, description: editing.description, supplier: editing.supplier ?? "", orderUom: editing.orderUom ?? "",
          packSize: editing.packSize ?? null, packUom: editing.packUom ?? "g", allergens: editing.allergens, vegan: editing.vegan ?? "",
          vegetarian: editing.vegetarian ?? "", halal: editing.halal ?? "", ingredientsText: "",
        }} />
      )}
      <form className="bar">
        <input className="grow" type="search" name="q" defaultValue={q} placeholder="Search ingredients" aria-label="Search ingredients" />
        <button>Search</button>
        {org.role !== "viewer" && <a className="btn p" href="?edit=new">New ingredient</a>}
      </form>
      <table>
        <thead><tr><th>Item #</th><th>Ingredient</th><th>Supplier</th><th>Order unit</th><th>Allergens</th><th>Diet</th></tr></thead>
        <tbody>
          {list.map((i) => (
            <tr key={i.code}>
              <td>{i.code}</td>
              <td><a href={`?edit=${encodeURIComponent(i.code)}`}><b>{i.description}</b></a></td>
              <td>{i.supplier}</td>
              <td>{i.orderUom}{i.packSize ? ` of ${i.packSize} ${i.packUom}` : ""}</td>
              <td>{i.allergens.map((a) => <span className="chip" key={a}>{a}</span>)}</td>
              <td>{i.vegan === "Y" ? "VE" : i.vegetarian === "Y" ? "V" : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

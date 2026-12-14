import Link from "next/link";
import { getOrg, loadKitchen } from "@/lib/data";
import { checkLine, rollup } from "@/lib/domain/recipes";
import { display, yieldBase } from "@/lib/domain/units";
import type { KitchenData } from "@/lib/domain/types";
import RecipeEditor from "./editor";

function Tree({ code, mult, d, seen }: { code: string; mult: number; d: KitchenData; seen: string[] }) {
  const r = d.recipes.get(code);
  if (!r) return null;
  return (
    <ul className="tree">
      {r.lines.map((ln, i) => {
        const c = checkLine(ln, d);
        const q = c.base != null ? c.base * mult : null;
        const qt = q != null && c.itemBase ? display(q, c.itemBase).join(" ") : `${ln.qty ?? ""} ${ln.uom}`;
        const sub = ln.type === "recipe" ? d.recipes.get(ln.itemCode) : undefined;
        const yb = sub ? yieldBase(sub, d.units) : 0;
        return (
          <li key={i}>
            <b>{qt}</b> {sub ? <Link href={`./${encodeURIComponent(sub.code)}`}>{sub.name}</Link> : c.name}
            {ln.note && <span className="mute"> {ln.note}</span>}
            {c.issue && <span className="warn"> ({c.issue})</span>}
            {sub && yb > 0 && q != null && !seen.includes(sub.code) && <Tree code={sub.code} mult={q / yb} d={d} seen={[...seen, code]} />}
          </li>
        );
      })}
    </ul>
  );
}

export default async function RecipePage({ params, searchParams }: { params: Promise<{ org: string; code: string }>; searchParams: Promise<{ make?: string }> }) {
  const { org: slug, code: raw } = await params;
  const { make } = await searchParams;
  const code = decodeURIComponent(raw);
  const org = await getOrg(slug);
  const { data, recipes, ingredients } = await loadKitchen(org.id);
  const isNew = code === "new";
  const r = recipes.get(code);
  if (!isNew && !r) return <p>Recipe {code} not found. <Link href={`/k/${slug}/recipes`}>All recipes</Link></p>;

  const nextCode = "RCP" + String(Math.max(0, ...[...recipes.keys()].map((k) => parseInt(k.replace(/\D/g, ""), 10) || 0)) + 1).padStart(5, "0");
  const options = {
    ingredients: [...ingredients.values()].map((i) => ({ code: i.code, name: i.description, base: i.packUom ? data.units.get(i.packUom)?.base ?? "" : "" })),
    recipes: [...recipes.values()].map((x) => ({ code: x.code, name: x.name, uom: x.yieldUom })),
    units: [...data.units.keys()],
  };
  const initial = r ? {
    code: r.code, name: r.name, type: r.type, category: r.category ?? "", yieldQty: r.yieldQty, yieldUom: r.yieldUom, portions: r.portions,
    method: String(r.extra.method ?? ""), criticalInfo: String(r.extra.critical_info ?? ""), serviceProcess: String(r.extra.service_process ?? ""),
    status: (r.extra.status as "active" | "inactive") ?? "active",
    lines: r.lines.map((l) => ({ type: l.type, itemCode: l.itemCode, qty: l.qty, uom: l.uom, note: l.note ?? "" })),
  } : { code: nextCode, name: "", type: "sub" as const, category: "", yieldQty: null, yieldUom: "kg", portions: null, method: "", criticalInfo: "", serviceProcess: "", status: "active" as const, lines: [] };

  const u = r ? rollup(r.code, data) : null;
  const scale = Number(make) || r?.portions || 1;
  const mult = r?.portions ? scale / r.portions : scale;

  return (
    <>
      <p><Link href={`/k/${slug}/recipes`}>← All recipes</Link></p>
      <h2>{r?.name ?? "New recipe"}</h2>
      {u && (
        <div className="bar">
          {[...u.allergens].map((a) => <span className="chip" key={a}>{a}</span>)}
          {u.allergens.size === 0 && <span className="chip g">No allergens found</span>}
          <span className="chip g">{u.vegan ? "Vegan" : u.vegetarian ? "Vegetarian" : "Not vegetarian"}</span>
          {u.incomplete && <span className="chip g">Dietary info incomplete</span>}
          {u.circular && <span className="chip">Circular sub recipe</span>}
        </div>
      )}
      <div className="cols">
        <RecipeEditor slug={slug} initial={initial} isNew={isNew} options={options} readOnly={org.role === "viewer"} />
        {r && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Full build-out</h3>
            <form className="bar"><label className="grow">{r.portions ? "Make for portions" : "Batches"}<input name="make" type="number" step="any" defaultValue={scale} /></label><button>Scale</button></form>
            <Tree code={r.code} mult={mult} d={data} seen={[]} />
          </div>
        )}
      </div>
    </>
  );
}

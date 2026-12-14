import Link from "next/link";
import { getOrg, loadKitchen } from "@/lib/data";
import { rollup } from "@/lib/domain/recipes";

export default async function Recipes({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ q?: string; type?: string }> }) {
  const { org: slug } = await params;
  const { q = "", type = "" } = await searchParams;
  const org = await getOrg(slug);
  const { data, recipes } = await loadKitchen(org.id);
  const query = q.toLowerCase();
  const list = [...recipes.values()].filter((r) => (!type || r.type === type) && (!query || `${r.code} ${r.name} ${r.category ?? ""}`.toLowerCase().includes(query)));
  return (
    <>
      <h2>Recipes</h2>
      <form className="bar">
        <input className="grow" type="search" name="q" defaultValue={q} placeholder="Search recipes" aria-label="Search recipes" />
        <select name="type" defaultValue={type} aria-label="Type" style={{ width: "auto" }}><option value="">All types</option><option value="main">Main recipe</option><option value="sub">Sub recipe</option></select>
        <button>Search</button>
        {org.role !== "viewer" && <Link className="btn p" href={`/k/${slug}/recipes/new`}>New recipe</Link>}
      </form>
      <table>
        <thead><tr><th>Code</th><th>Recipe</th><th>Type</th><th>Category</th><th className="n">Yield</th><th>Allergens</th></tr></thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.code}>
              <td>{r.code}</td>
              <td><Link href={`/k/${slug}/recipes/${encodeURIComponent(r.code)}`}><b>{r.name}</b></Link></td>
              <td>{r.type === "main" ? "Main" : "Sub"}</td>
              <td>{r.category}</td>
              <td className="n">{r.yieldQty} {r.yieldUom}{r.portions ? ` · ${r.portions} ptn` : ""}</td>
              <td>{[...rollup(r.code, data).allergens].map((a) => <span className="chip" key={a}>{a}</span>)}</td>
            </tr>
          ))}
          {list.length === 0 && <tr><td colSpan={6} className="mute">No recipes match.</td></tr>}
        </tbody>
      </table>
    </>
  );
}

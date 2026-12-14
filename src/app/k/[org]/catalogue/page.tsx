import { getOrg } from "@/lib/data";
import { supabase } from "@/lib/supabase/server";

export default async function Catalogue({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ q?: string }> }) {
  const { org: slug } = await params;
  const { q = "" } = await searchParams;
  const org = await getOrg(slug);
  const sb = await supabase();
  let query = sb.from("catalogue_items").select("item_no,name,brand,price,order_uom,price_uom", { count: "exact" }).eq("org_id", org.id).order("name").limit(150);
  const term = q.trim().replace(/[%,()*]/g, " ");
  if (term) query = query.or(`name.ilike.*${term}*,brand.ilike.*${term}*,item_no.ilike.*${term}*`);
  const [{ data, count }, { data: ings }] = await Promise.all([query, sb.from("ingredients").select("code").eq("org_id", org.id).limit(10000)]);
  const have = new Set((ings ?? []).map((i) => i.code));
  return (
    <>
      <h2>Supplier catalogue</h2>
      <form className="bar"><input className="grow" type="search" name="q" defaultValue={q} placeholder="Search by name, brand or item #" aria-label="Search catalogue" /><button>Search</button></form>
      <p className="note">Showing {data?.length ?? 0} of {count ?? 0} items.</p>
      <table>
        <thead><tr><th>Item #</th><th>Product</th><th>Brand</th><th>Order unit</th><th className="n">Price</th><th /></tr></thead>
        <tbody>
          {(data ?? []).map((c) => (
            <tr key={c.item_no}>
              <td>{c.item_no}</td><td>{c.name}</td><td>{c.brand}</td><td>{c.order_uom || c.price_uom}</td>
              <td className="n">{c.price != null ? `$${Number(c.price).toFixed(2)}` : ""}</td>
              <td>{have.has(c.item_no) ? <span className="chip g">Ingredient</span> : org.role !== "viewer" && <a className="btn" href={`/k/${slug}/ingredients?from=${encodeURIComponent(c.item_no)}`}>Add as ingredient</a>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

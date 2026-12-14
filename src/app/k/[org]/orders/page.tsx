import { getOrg, loadKitchen, loadPlan } from "@/lib/data";
import { buildOrderList } from "@/lib/domain/orders";
import { display } from "@/lib/domain/units";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const longDate = (s: string) => { const d = new Date(`${s}T00:00:00`); return `${DAYS[d.getDay()]} ${d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`; };
const fmt = (q: number, base: string | null, force?: boolean) => { const [a, u] = display(q, base, force); return `${a.toLocaleString("en-AU")} ${u}`; };

export default async function Orders({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { org: slug } = await params;
  const { from, to } = await searchParams;
  const org = await getOrg(slug);
  const [{ data }, plan] = await Promise.all([loadKitchen(org.id), loadPlan(org.id, from, to)]);
  const out = buildOrderList(plan, data);
  return (
    <>
      <h2>Order list</h2>
      <form className="bar">
        <label>From<input type="date" name="from" defaultValue={from} /></label>
        <label>To<input type="date" name="to" defaultValue={to} /></label>
        <button>Show</button>
      </form>
      <p className="note">{plan.length} plan lines. Bold rows are each day&apos;s total per ingredient with order units rounded up; lighter rows show the dish and sub recipe each amount is for.</p>
      {out.days.map((day) => (
        <section key={day.date}>
          <div className="day">{longDate(day.date)}</div>
          <div className="scroll">
            <table>
              <thead><tr><th>Ingredient</th><th className="n">Total</th><th className="n">Order</th><th>For dish</th><th>Via component</th><th>Event</th></tr></thead>
              <tbody>
                {day.items.flatMap((it) => {
                  const big = ["kg", "L"].includes(display(it.total, it.base)[1]);
                  return [
                    <tr className="tot" key={it.code}><td>{it.description} <span className="mute">{it.code}</span></td><td className="n">{fmt(it.total, it.base)}</td><td className="n">{it.orderQty != null ? `${it.orderQty} ${it.orderUom ?? ""}` : ""}</td><td colSpan={3}>{it.supplier}</td></tr>,
                    ...it.parts.map((p, i) => <tr className="part" key={`${it.code}-${i}`}><td /><td className="n">{fmt(p.qty, it.base, it.base === "ea" ? undefined : big)}</td><td /><td>{p.dish}</td><td>{p.path}</td><td>{p.event}</td></tr>),
                  ];
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {out.days.length === 0 && <p className="mute">Nothing planned in this range.</p>}
      <h3>{out.issues.length ? `Check before ordering (${out.issues.length})` : "No issues found"}</h3>
      <ul className="issues">{out.issues.map((s) => <li key={s}>{s}</li>)}</ul>
    </>
  );
}

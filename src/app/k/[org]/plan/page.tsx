import { getOrg, loadKitchen, loadPlan } from "@/lib/data";
import { batchesFor } from "@/lib/domain/recipes";
import PlanTable from "./table";

export default async function Plan({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const org = await getOrg(slug);
  const [{ recipes }, plan] = await Promise.all([loadKitchen(org.id), loadPlan(org.id)]);
  const rows = plan.map((p) => {
    const r = recipes.get(p.recipeCode);
    return { ...p, recipeLabel: r ? `${r.code} | ${r.name}` : "", batches: r ? batchesFor(r, p.qty, p.basis) : null };
  });
  return (
    <>
      <h2>Production plan</h2>
      <p className="note">Pick a dish, how many and what the number counts, and the prep date. Changes save as you go.</p>
      <PlanTable slug={slug} rows={rows} recipes={[...recipes.values()].map((r) => `${r.code} | ${r.name}`)} readOnly={org.role === "viewer"} />
    </>
  );
}

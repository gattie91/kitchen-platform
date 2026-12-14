/**
 * Merged ordering list: explodes planned dishes through every sub recipe level
 * and totals each ingredient per prep date, keeping a per-dish breakdown.
 * Same rules as the workbook's BuildOrderList Office Script.
 */
import type { KitchenData, PlanLine } from "./types";
import { batchesFor, checkLine } from "./recipes";
import { perOrderUnit, ingredientBase, yieldBase } from "./units";

export interface OrderPart { planId: string; dish: string; path: string; event: string; qty: number }
export interface OrderItem {
  code: string; description: string; supplier: string; base: string | null;
  total: number; // base units
  orderQty: number | null; orderUom: string | null; // whole order units, rounded up per day
  parts: OrderPart[];
}
export interface OrderList { days: { date: string; items: OrderItem[] }[]; issues: string[] }

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildOrderList(plan: PlanLine[], d: KitchenData): OrderList {
  const issues: string[] = [];
  const seen = new Set<string>();
  const addIssue = (s: string) => { if (!seen.has(s)) { seen.add(s); issues.push(s); } };
  const byDate = new Map<string, Map<string, OrderItem>>();

  const explode = (p: PlanLine, dish: string, code: string, mult: number, path: string[], visiting: string[]) => {
    const rec = d.recipes.get(code);
    if (!rec || rec.lines.length === 0) { addIssue(`Recipe ${code} (${rec?.name ?? "?"}) has no lines, nothing to order.`); return; }
    for (const ln of rec.lines) {
      const c = checkLine(ln, d);
      const where = `${code} ${rec.name} → ${ln.itemCode} ${c.name}`;
      if (c.issue || c.base == null) { addIssue(`${cap(c.issue ?? "no quantity")}, line skipped: ${where}`); continue; }
      if (ln.type === "recipe") {
        if (visiting.includes(ln.itemCode)) { addIssue(`Circular reference, line skipped: ${[...visiting, ln.itemCode].join(" → ")}`); continue; }
        const sub = d.recipes.get(ln.itemCode)!;
        const yb = yieldBase(sub, d.units);
        if (!(yb > 0)) { addIssue(`Sub recipe has no yield, line skipped: ${where}`); continue; }
        explode(p, dish, ln.itemCode, (mult * c.base) / yb, [...path, sub.name], [...visiting, ln.itemCode]);
        continue;
      }
      const ing = d.ingredients.get(ln.itemCode)!;
      let day = byDate.get(p.date);
      if (!day) { day = new Map(); byDate.set(p.date, day); }
      let item = day.get(ing.code);
      if (!item) {
        item = { code: ing.code, description: ing.description, supplier: ing.supplier ?? "", base: ingredientBase(ing, d.units), total: 0, orderQty: null, orderUom: ing.orderUom ?? null, parts: [] };
        day.set(ing.code, item);
      }
      const q = c.base * mult;
      item.total += q;
      const pathText = path.length ? path.join(" › ") : "(in dish directly)";
      let part = item.parts.find((x) => x.planId === p.id && x.path === pathText);
      if (!part) { part = { planId: p.id, dish, path: pathText, event: p.event ?? "", qty: 0 }; item.parts.push(part); }
      part.qty += q;
    }
  };

  for (const p of plan) {
    const r = d.recipes.get(p.recipeCode);
    if (!p.date) { addIssue(`Plan line for ${r?.name ?? p.recipeCode} has no prep date, skipped.`); continue; }
    if (!r) { addIssue(`Plan line on ${p.date}: recipe ${p.recipeCode || "(none)"} not found, skipped.`); continue; }
    const b = batchesFor(r, p.qty, p.basis);
    if (b == null) {
      addIssue(`Plan line ${r.name} on ${p.date}: cannot work out batches${p.basis === "portions" ? " (recipe has no portions, use batches or yield)" : ""}.`);
      continue;
    }
    const unit = p.basis === "yield" ? r.yieldUom : p.basis;
    explode(p, `${r.name} (${p.qty} ${unit})`, r.code, b, [], [r.code]);
  }

  const days = [...byDate.keys()].sort().map((date) => {
    const items = [...byDate.get(date)!.values()].sort((a, b) => a.description.localeCompare(b.description));
    for (const it of items) {
      const ing = d.ingredients.get(it.code)!;
      const per = perOrderUnit(ing, d.units);
      if (per) it.orderQty = Math.ceil(it.total / per - 1e-9);
      else addIssue(`No pack size or order unit, order qty left blank: ${it.code} ${it.description}`);
    }
    return { date, items };
  });
  return { days, issues };
}

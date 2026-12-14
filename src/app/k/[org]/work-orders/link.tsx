"use client";
import { useTransition } from "react";
import { linkDish } from "./actions";

export default function DishLink({ slug, description, current, recipes, disabled }: { slug: string; description: string; current: string; recipes: { code: string; name: string }[]; disabled: boolean }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={`Recipe for ${description}`}
      defaultValue={current}
      disabled={disabled || pending}
      onChange={(e) => { const v = e.target.value; start(() => linkDish(slug, description, v)); }}
      style={{ minWidth: 200 }}
    >
      <option value="">Not linked</option>
      {recipes.map((r) => <option key={r.code} value={r.code}>{r.code} | {r.name}</option>)}
    </select>
  );
}

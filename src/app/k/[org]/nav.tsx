"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [["recipes", "Recipes"], ["plan", "Production plan"], ["orders", "Order list"], ["work-orders", "Work orders"], ["ingredients", "Ingredients"], ["catalogue", "Catalogue"], ["settings", "Settings"]];

export default function Nav({ slug }: { slug: string }) {
  const path = usePathname();
  return (
    <nav>
      {LINKS.map(([k, label]) => {
        const href = `/k/${slug}/${k}`;
        return <Link key={k} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>{label}</Link>;
      })}
      <Link href="/account" aria-current={path === "/account" ? "page" : undefined}>Account</Link>
    </nav>
  );
}

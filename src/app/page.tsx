export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { supabase, supabaseConfigured } from "@/lib/supabase/server";

export default async function Home() {
  if (!supabaseConfigured()) {
    return <main><h2>Almost there</h2><p>Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see README) to start.</p></main>;
  }
  const sb = await supabase();
  const { data: user } = await sb.auth.getUser();
  if (!user.user) redirect("/login");
  const { data } = await sb.from("orgs").select("slug,name").order("name");
  if (data?.length === 1) redirect(`/k/${data[0].slug}/recipes`);
  return (
    <main>
      <h2>Your kitchens</h2>
      {data?.length ? <ul>{data.map((o) => <li key={o.slug}><a href={`/k/${o.slug}/recipes`}>{o.name}</a></li>)}</ul>
        : <p>You are not in any kitchen yet. Ask your kitchen's owner to add you.</p>}
    </main>
  );
}

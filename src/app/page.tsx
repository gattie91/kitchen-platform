export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { supabase, supabaseConfigured } from "@/lib/supabase/server";

async function createKitchen(form: FormData) {
  "use server";
  const name = String(form.get("name") ?? "").trim();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "kitchen";
  const sb = await supabase();
  const { error } = await sb.rpc("create_org", { org_name: name, org_slug: slug });
  if (error) throw new Error(error.message);
  redirect(`/k/${slug}/settings`);
}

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
        : (
          <>
            <p>You are not in any kitchen yet. Ask your kitchen&apos;s owner to add you, or set up a new kitchen.</p>
            <form action={createKitchen} className="card bar" style={{ maxWidth: 520 }}>
              <label className="grow">Kitchen name<input name="name" required placeholder="ICC Sydney" /></label>
              <button className="p">Create kitchen</button>
            </form>
          </>
        )}
    </main>
  );
}

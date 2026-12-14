export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { supabase, supabaseConfigured } from "@/lib/supabase/server";

async function createKitchen(form: FormData) {
  "use server";
  const name = String(form.get("name") ?? "").trim();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).padEnd(2, "0");
  const sb = await supabase();
  const { error } = await sb.rpc("create_org", { org_name: name, org_slug: slug });
  if (error) {
    const msg = /create_org|function/i.test(error.message)
      ? "The database is missing the create_org setup step. Run the second setup file in the Supabase SQL editor, then try again."
      : /duplicate|unique/i.test(error.message)
        ? `A kitchen with the address "${slug}" already exists. Try a different name.`
        : error.message;
    redirect(`/?error=${encodeURIComponent(msg)}`);
  }
  redirect(`/k/${slug}/settings`);
}

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (!supabaseConfigured()) {
    return <main><h2>Almost there</h2><p>Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see README) to start.</p></main>;
  }
  const sb = await supabase();
  const { data: user } = await sb.auth.getUser();
  if (!user.user) redirect("/login");
  const { data, error: listError } = await sb.from("orgs").select("slug,name").order("name");
  if (listError) return <main><h2>Your kitchens</h2><p className="warn" role="alert">Could not read your kitchens: {listError.message}</p></main>;
  if (data?.length === 1 && !error) redirect(`/k/${data[0].slug}/recipes`);
  return (
    <main>
      <h2>Your kitchens</h2>
      <p className="note">Signed in as {user.user.email} · <a href="/account">Account and password</a></p>
      {error && data?.length ? <p className="warn" role="alert">{error}</p> : null}
      {data?.length ? <ul>{data.map((o) => <li key={o.slug}><a href={`/k/${o.slug}/recipes`}>{o.name}</a></li>)}</ul>
        : (
          <>
            <p>You are not in any kitchen yet. Ask your kitchen&apos;s owner to add you, or set up a new kitchen.</p>
            {error && <p className="warn" role="alert">{error}</p>}
            <form action={createKitchen} className="card bar" style={{ maxWidth: 520 }}>
              <label className="grow">Kitchen name<input name="name" required placeholder="ICC Sydney" /></label>
              <button className="p">Create kitchen</button>
            </form>
          </>
        )}
    </main>
  );
}

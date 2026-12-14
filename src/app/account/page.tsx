export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

async function setPassword(form: FormData) {
  "use server";
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password.length < 8) redirect(`/account?error=${encodeURIComponent("Use at least 8 characters.")}`);
  if (password !== confirm) redirect(`/account?error=${encodeURIComponent("The two passwords don't match.")}`);
  const sb = await supabase();
  const { error } = await sb.auth.updateUser({ password });
  if (error) redirect(`/account?error=${encodeURIComponent(error.message)}`);
  redirect("/account?saved=1");
}

async function signOut() {
  "use server";
  const sb = await supabase();
  await sb.auth.signOut();
  redirect("/login");
}

export default async function Account({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { error, saved } = await searchParams;
  const sb = await supabase();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  return (
    <main style={{ maxWidth: 420 }}>
      <p className="note"><a href="/">Back to your kitchens</a></p>
      <h2>Account</h2>
      <p>Signed in as {data.user.email}</p>
      {error && <p className="warn" role="alert">{error}</p>}
      {saved && <p role="status">Password saved. You can now sign in with your email and password.</p>}
      <form action={setPassword} className="card">
        <h3 style={{ marginTop: 0 }}>Set a password</h3>
        <label>New password<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
        <label>Confirm password<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
        <button className="p">Save password</button>
      </form>
      <form action={signOut}><button>Sign out</button></form>
    </main>
  );
}

export const dynamic = "force-dynamic";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";

function friendly(message: string) {
  if (/rate limit|too many|seconds/i.test(message))
    return "Too many sign-in emails have been sent recently. Wait a while and try again, or sign in with a password if you have set one.";
  if (/signups not allowed|not found|otp_disabled/i.test(message))
    return "That email has not been added yet. Ask your kitchen's owner to invite you.";
  if (/invalid login credentials/i.test(message)) return "That email and password don't match.";
  return message;
}

async function sendLink(form: FormData) {
  "use server";
  const email = String(form.get("email") ?? "").trim();
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const sb = await supabase();
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${origin}/auth/callback`, shouldCreateUser: false } });
  if (error) redirect(`/login?error=${encodeURIComponent(friendly(error.message))}`);
  redirect(`/login?sent=1`);
}

async function signInWithPassword(form: FormData) {
  "use server";
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const sb = await supabase();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) redirect(`/login?error=${encodeURIComponent(friendly(error.message))}`);
  redirect("/");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  const { error, sent } = await searchParams;
  return (
    <main style={{ maxWidth: 420 }}>
      <h2>Sign in</h2>
      {error && <p className="warn" role="alert">{error}</p>}
      {sent && <p role="status">Check your inbox (and junk folder) for the sign-in link. Open it in this same browser.</p>}
      <form action={sendLink} className="card">
        <label>Work email<input name="email" type="email" required autoComplete="email" /></label>
        <p className="note">We&apos;ll email you a sign-in link. Only people already added to a kitchen can sign in.</p>
        <button className="p">Email me a link</button>
      </form>
      <form action={signInWithPassword} className="card">
        <h3 style={{ marginTop: 0 }}>Or use a password</h3>
        <label>Work email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
        <p className="note">Set a password on the Account page once you are signed in.</p>
        <button>Sign in</button>
      </form>
    </main>
  );
}

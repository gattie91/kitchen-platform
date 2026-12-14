import { headers } from "next/headers";
import { supabase } from "@/lib/supabase/server";

async function sendLink(form: FormData) {
  "use server";
  const email = String(form.get("email") ?? "").trim();
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const sb = await supabase();
  await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${origin}/auth/callback`, shouldCreateUser: false } });
}

export default function Login() {
  return (
    <main style={{ maxWidth: 420 }}>
      <h2>Sign in</h2>
      <form action={sendLink} className="card">
        <label>Work email<input name="email" type="email" required autoComplete="email" /></label>
        <p className="note">We'll email you a sign-in link. Only people already added to a kitchen can sign in.</p>
        <button className="p">Email me a link</button>
      </form>
    </main>
  );
}

import { NextResponse, type NextRequest } from "next/server";
import { supabase } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const fail = (msg: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}`, request.url));
  if (params.get("error_description")) return fail(params.get("error_description")!);
  if (code) {
    const sb = await supabase();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) return fail("That sign-in link has expired or was opened in a different browser. Request a new link and open it in the same browser.");
  }
  return NextResponse.redirect(new URL("/", request.url));
}

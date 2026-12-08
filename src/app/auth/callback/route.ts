import { NextResponse } from "next/server";
import { userClient } from "@/lib/supabase/server";

// Google sends people back here after they sign in.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, url.origin));

  const providerError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (providerError) return fail(/database error|agency/i.test(providerError) ? "domain" : "google");
  if (!code) return fail("google");

  const sb = await userClient();
  const { error } = await sb.auth.exchangeCodeForSession(code);
  if (error) return fail(/database error|agency/i.test(error.message) ? "domain" : "session");
  return NextResponse.redirect(new URL(safeNext, url.origin));
}

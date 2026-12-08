import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { secretKey, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./env";

/** Client acting as the signed-in person. Row-level security decides what they can see. */
export async function userClient() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only. The proxy refreshes them.
        }
      },
    },
  });
}

/** Server-only client that bypasses row-level security. Use only after checking access. */
export function adminClient() {
  return createClient(SUPABASE_URL, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Who is signed in, for display. Checks the session token locally where possible (no extra network trip). */
export async function currentUser(): Promise<{ id: string; email: string | null } | null> {
  const sb = await userClient();
  const { data } = await sb.auth.getClaims();
  const c = data?.claims;
  return c?.sub ? { id: c.sub, email: (c.email as string | undefined) ?? null } : null;
}

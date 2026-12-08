// Supabase settings. The URL and publishable key are safe in the browser.
// The secret (service role) key is server-only and never sent to the browser.

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

// DEMO_MODE=1 forces sample data even when the database is connected (for a demo copy of the app).
export const isDemo = () => process.env.DEMO_MODE === "1";
export const isLive = () => !isDemo() && !!(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

export function secretKey(): string {
  const k = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!k) throw new Error("SUPABASE_SECRET_KEY is not set. An admin needs to add it in Vercel.");
  return k;
}

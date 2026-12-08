import { isLive, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { GoogleButton } from "./GoogleButton";

const ERRORS: Record<string, string> = {
  domain: "That account is not an agency account. Sign in with your @wearevx.com or @vertixal.com Google account.",
  google: "Google sign-in was cancelled or did not finish. Please try again.",
  session: "We could not finish signing you in. Please try again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] ?? ERRORS.session : null;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") ? sp.next : "/";
  return (
    <div className="max-w-md mx-auto mt-16 card">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="muted mt-2 mb-6">Use your agency Google account (@wearevx.com or @vertixal.com).</p>
      {sp.signedout && <p className="text-sm mb-4">You are signed out.</p>}
      {error && <p className="text-sm text-critical mb-4" role="alert">{error}</p>}
      {isLive() ? (
        <GoogleButton url={SUPABASE_URL} publishableKey={SUPABASE_PUBLISHABLE_KEY} next={next} />
      ) : (
        <p className="text-sm">Login is switched off because the app is running on sample data.</p>
      )}
    </div>
  );
}

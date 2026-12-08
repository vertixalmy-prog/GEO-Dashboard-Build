"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useState } from "react";

export function GoogleButton({ url, publishableKey, next }: { url: string; publishableKey: string; next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function signIn() {
    setBusy(true);
    setError(null);
    const sb = createBrowserClient(url, publishableKey);
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setBusy(false);
      setError("Google sign-in is not available right now. Ask the GEO admin to check that Google login is switched on.");
    }
  }
  return (
    <div>
      <button
        onClick={signIn}
        disabled={busy}
        className="w-full rounded bg-brand text-white px-4 py-3 font-medium disabled:opacity-60"
      >
        {busy ? "Opening Google…" : "Sign in with your agency Google account"}
      </button>
      {error && <p className="text-sm text-critical mt-3">{error}</p>}
    </div>
  );
}

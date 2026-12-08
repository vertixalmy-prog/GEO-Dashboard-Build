"use client";

// Shown when a page fails to load. Plain words, one next step, and a code for the admin.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card max-w-xl space-y-3">
      <h1 className="text-xl font-semibold">Something went wrong loading this page</h1>
      <p>Please try again. If it keeps happening, send the GEO admin a screenshot of this box.</p>
      <button onClick={reset} className="rounded bg-brand text-white px-4 py-2 text-sm">Try again</button>
      {error.digest && <p className="muted text-xs">Error code: {error.digest}</p>}
    </div>
  );
}

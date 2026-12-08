"use client";

import { useEffect, useState } from "react";
import type { ReadinessResult } from "@/lib/readiness/check";
import { fixesFromReadiness, prioritise, type Fix } from "@/lib/scoring/fixes";

type State =
  | { kind: "loading" }
  | { kind: "done"; result: ReadinessResult }
  | { kind: "error"; message: string };

const STATUS = {
  pass: { icon: "✅", label: "OK" },
  warn: { icon: "⚠️", label: "Could be better" },
  fail: { icon: "⛔", label: "Needs fixing" },
  unknown: { icon: "❔", label: "Could not check" },
} as const;

function useReadiness(slug: string) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45_000);
    fetch(`/api/readiness?client=${encodeURIComponent(slug)}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "The check failed.");
        if (!cancelled) setState({ kind: "done", result: body });
      })
      .catch((e: Error) => {
        if (!cancelled)
          setState({ kind: "error", message: e.name === "AbortError" ? "The website took too long to respond." : e.message });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [slug, attempt]);
  return {
    state,
    retry: () => {
      setState({ kind: "loading" });
      setAttempt((a) => a + 1);
    },
  };
}

export function FixesAndReadiness({ slug, answerFixes, website }: { slug: string; answerFixes: Fix[]; website: string }) {
  const { state, retry } = useReadiness(slug);
  const siteFixes = state.kind === "done" ? fixesFromReadiness(state.result.checks) : [];
  const fixes = prioritise([...answerFixes, ...siteFixes]);

  return (
    <>
      <section className="card" id="fixes">
        <h2 className="text-lg font-semibold">What to do next</h2>
        <p className="muted text-sm mt-1 mb-4">
          Ranked by likely impact. Each item says who usually does it.
          {state.kind === "loading" && " Checking the website now; website fixes will be added in a moment."}
        </p>
        {fixes.length === 0 ? (
          <p className="text-sm">Nothing urgent. Keep the schedule running and watch for alerts.</p>
        ) : (
          <ol className="space-y-4">
            {fixes.map((f, i) => (
              <li key={f.id} className="grid grid-cols-[28px_1fr] gap-2">
                <span className="num font-semibold muted">{i + 1}.</span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <PriorityTag p={f.priority} />
                    <span className="text-xs rounded bg-page border border-grid px-2 py-0.5">{f.owner}</span>
                  </div>
                  <div className="font-medium mt-1">{f.title}</div>
                  <div className="text-sm muted">{f.why}</div>
                  <div className="text-sm mt-1"><strong>Do this:</strong> {f.action}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="card" id="website">
        <h2 className="text-lg font-semibold">Website readiness</h2>
        <p className="muted text-sm mt-1 mb-4">
          Can AI assistants find, read and understand{" "}
          <a href={website} className="underline" target="_blank" rel="noreferrer">the client&apos;s page</a>? This is a live
          check of the real website, not sample data.
        </p>
        {state.kind === "loading" && <p className="text-sm" aria-live="polite">Checking the website… this usually takes under 15 seconds.</p>}
        {state.kind === "error" && (
          <div className="text-sm">
            <p>We could not finish the check: {state.message}</p>
            <button onClick={retry} className="mt-2 rounded border border-grid px-3 py-1 hover:bg-page">Try again</button>
          </div>
        )}
        {state.kind === "done" && (
          <>
            {state.result.error && (
              <div className="text-sm mb-3">
                <p>{state.result.error}</p>
                <button onClick={retry} className="mt-2 rounded border border-grid px-3 py-1 hover:bg-page">Try again</button>
              </div>
            )}
            {state.result.checks.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left muted border-b border-grid">
                  <th className="py-2 pr-3 font-normal">Check</th>
                  <th className="py-2 pr-3 font-normal">Result</th>
                  <th className="py-2 font-normal">Details</th>
                </tr>
              </thead>
              <tbody>
                {state.result.checks.map((c) => (
                  <tr key={c.id} className="border-b border-grid align-top">
                    <td className="py-2 pr-3">{c.label}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <span aria-hidden>{STATUS[c.status].icon}</span> {STATUS[c.status].label}
                    </td>
                    <td className="py-2 muted">{c.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
            <p className="muted text-xs mt-2">Checked {new Date(state.result.checkedAt).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })}.</p>
          </>
        )}
      </section>
    </>
  );
}

function PriorityTag({ p }: { p: Fix["priority"] }) {
  const style =
    p === "High"
      ? { background: "#fde8e8", color: "#a11d1e" }
      : p === "Medium"
        ? { background: "#fff1e6", color: "#8a3a0c" }
        : { background: "#eef2f7", color: "#3d4a5c" };
  return (
    <span className="text-xs font-semibold rounded px-2 py-0.5" style={style}>
      {p} priority
    </span>
  );
}

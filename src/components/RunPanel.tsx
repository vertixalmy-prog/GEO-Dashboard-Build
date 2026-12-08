"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

// "Run a new pull" button, its confirm box (with cost) and the live progress bar.

interface Preview {
  client: string;
  questions: number;
  repeats: number;
  answers: number;
  assistants: string[];
  skipped: string[];
  estimatedCostUsd: number;
  estimatedCostMyr: number;
}
interface Progress {
  id: string;
  status: "queued" | "running" | "done" | "partial" | "failed" | "cancelled";
  total: number;
  done: number;
  failed: number;
  costUsd: number;
  estimatedCostUsd: number | null;
  createdAt: string;
  problems?: string[];
}

export function RunPanel({
  slug,
  live,
  activeRunId,
  big = false,
}: {
  slug: string;
  live: boolean;
  activeRunId: string | null;
  big?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [runId, setRunId] = useState<string | null>(activeRunId);
  const [progress, setProgress] = useState<Progress | null>(null);
  const failures = useRef(0);

  const openConfirm = useCallback(async () => {
    setOpen(true);
    setError(null);
    setPreview(null);
    try {
      const res = await fetch(`/api/runs?client=${encodeURIComponent(slug)}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) setError(body.error ?? "Something went wrong. Please try again.");
      else setPreview(body);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    }
  }, [slug]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client: slug, reason }),
      });
      const body = await res.json();
      if (res.status === 409 && body.activeRunId) {
        setRunId(body.activeRunId);
        setOpen(false);
      } else if (!res.ok) {
        setError(body.error ?? "We couldn't start the pull. Please try again.");
      } else {
        setRunId(body.id);
        setProgress(body);
        setOpen(false);
        setReason("");
      }
    } catch {
      setError("We couldn't reach the server. Nothing was started. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  // Check progress every 3 seconds while a pull is going.
  useEffect(() => {
    if (!runId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch(`/api/runs/${runId}`, { cache: "no-store" });
        if (res.ok) {
          failures.current = 0;
          const p: Progress = await res.json();
          if (stop) return;
          setProgress(p);
          if (!["queued", "running"].includes(p.status)) {
            router.refresh();
            return;
          }
        } else failures.current++;
      } catch {
        failures.current++;
      }
      if (!stop) timer = setTimeout(tick, failures.current > 3 ? 15000 : 3000);
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [runId, router]);

  const running = progress && ["queued", "running"].includes(progress.status);
  const finished = progress && !running;

  if (!live) {
    return (
      <button
        disabled
        title="This is sample data. Pulls start working once the database and AI API keys are set up."
        className="rounded bg-brand text-white px-4 py-2 text-sm opacity-50 cursor-not-allowed"
      >
        Run a new pull
      </button>
    );
  }

  return (
    <div className={big ? "space-y-3" : "flex flex-col items-end gap-2"}>
      {!running && (
        <button onClick={openConfirm} className={`rounded bg-brand text-white font-medium ${big ? "px-5 py-3" : "px-4 py-2 text-sm"}`}>
          Run a new pull
        </button>
      )}

      {runId && !progress && <p className="muted text-sm">Checking progress…</p>}
      {running && <ProgressBar p={progress} />}
      {finished && (
        <p className="text-sm" role="status">
          {progress.status === "done" && "✅ Pull finished. The dashboard below now shows the new results."}
          {progress.status === "partial" &&
            `✅ Pull finished. ${progress.failed} answers failed and are left out; the rest are shown below.`}
          {progress.status === "failed" &&
            "❌ This pull failed: fewer than half the answers came back. Nothing below changed. Try again later, or tell the GEO admin."}
          {progress.status === "cancelled" && "This pull was cancelled."}
        </p>
      )}
      {finished && (progress.problems?.length ?? 0) > 0 && (
        <div className="text-sm text-left">
          <p className="font-medium">What went wrong:</p>
          <ul className="list-disc pl-5">
            {progress.problems!.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="run-title">
          <div className="card max-w-lg w-full bg-surface text-left space-y-4">
            <h2 id="run-title" className="text-lg font-semibold">Run a new pull{preview ? ` for ${preview.client}` : ""}?</h2>
            {!preview && !error && <p className="muted">Working out the cost…</p>}
            {preview && preview.assistants.length === 0 && (
              <p>
                No AI assistants are set up yet, so there is nothing to ask. An admin needs to add at least one API key in Vercel
                (for example <code>GEMINI_API_KEY</code>) and redeploy. Nothing has been charged.
              </p>
            )}
            {preview && preview.assistants.length > 0 && (
              <>
                <p>
                  We will ask {preview.assistants.length} AI assistant{preview.assistants.length === 1 ? "" : "s"} ({preview.assistants.join(", ")}){" "}
                  {preview.questions} questions, {preview.repeats} times each: <b>{preview.answers} answers</b>.
                </p>
                <p className="text-lg">
                  Estimated cost: <b className="num">US${preview.estimatedCostUsd.toFixed(2)}</b>{" "}
                  <span className="muted num">(about RM{preview.estimatedCostMyr})</span>
                </p>
                <p className="muted text-sm">This is charged to the client as one pull. It usually takes 5 to 10 minutes. You can leave this page; the pull keeps going.</p>
                {preview.skipped.length > 0 && (
                  <p className="text-sm">⚠️ Not included because they are not set up yet: {preview.skipped.join(", ")}.</p>
                )}
                <label className="block text-sm font-medium">
                  Reason or billing reference <span className="muted font-normal">(shows on the invoice list)</span>
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={200}
                    placeholder="e.g. December report, PO 1234"
                    className="mt-1 w-full rounded border border-grid px-3 py-2 font-normal"
                    autoFocus
                  />
                </label>
              </>
            )}
            {error && <p className="text-critical text-sm" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <button onClick={() => setOpen(false)} className="rounded border border-grid px-4 py-2 text-sm">
                Cancel
              </button>
              <button
                onClick={start}
                disabled={!preview || preview.assistants.length === 0 || busy || reason.trim().length < 3}
                className="rounded bg-brand text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
              >
                {busy ? "Starting…" : preview ? `Start pull (US$${preview.estimatedCostUsd.toFixed(2)})` : "Start pull"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProgressBar({ p }: { p: Progress }) {
  const handled = p.done + p.failed;
  const pct = p.total ? Math.round((handled / p.total) * 100) : 0;
  return (
    <div className="w-full min-w-64 max-w-md" role="status" aria-live="polite">
      <div className="flex justify-between text-sm">
        <span>{p.status === "queued" ? "Waiting to start…" : "Collecting answers…"}</span>
        <span className="num">
          {handled} of {p.total} ({pct}%)
        </span>
      </div>
      <div className="mt-1 h-3 rounded bg-grid overflow-hidden">
        <div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="muted text-xs mt-1">
        {p.failed > 0 ? `${p.failed} failed so far (we retry a few times). ` : ""}Usually 5 to 10 minutes. You can leave this page.
      </p>
    </div>
  );
}

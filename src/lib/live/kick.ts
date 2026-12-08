import "server-only";

// Starting the background worker.
//
// runWorkerHere(): run it inside the current request, after the response is sent. This is the
// main path: no web call back to ourselves, so Vercel's deployment protection or a wrong
// address can't block it. The database lease makes extra calls cheap: if a worker is already
// running, the call returns at once.
//
// kickWorker(): a web call to /api/worker, used only when a worker hands over to a fresh one
// after its ~4 minutes. It uses the stable production address, never a per-deployment one.

export async function runWorkerHere(): Promise<void> {
  const { runWorker } = await import("./worker");
  try {
    const r = await runWorker();
    if (r.ran) console.log(`worker: processed ${r.processed}, remaining ${r.remaining}`);
    if (r.ran && r.remaining > 0) await kickWorker();
  } catch (e) {
    console.error("worker failed", e);
  }
}

function workerUrl(): string | null {
  const host = process.env.APP_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) return null;
  return new URL("/api/worker", host.startsWith("http") ? host : `https://${host}`).toString();
}

export async function kickWorker(): Promise<void> {
  const secret = process.env.CRON_SECRET;
  const url = workerUrl();
  if (!secret || !url) {
    console.warn("worker: cannot hand over (CRON_SECRET or production URL missing); the next progress check restarts it");
    return;
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status !== 202) console.warn(`worker: hand-over got HTTP ${res.status} from ${url}`);
  } catch (e) {
    // Safe to miss: the next progress check or the scheduled safety net starts it again.
    console.warn("worker: hand-over failed", e);
  }
}

import "server-only";

// Wakes the background worker with a fast request to /api/worker. The worker answers at once
// and does its work after responding, so this never holds up the person's screen.
export async function kickWorker(origin: string): Promise<void> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return; // nothing to kick without the shared secret; the scheduled run still works
  try {
    await fetch(new URL("/api/worker", origin), {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // A missed kick is safe: the next progress check or the scheduled safety net kicks again.
  }
}

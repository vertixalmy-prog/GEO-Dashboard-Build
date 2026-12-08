import { after, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { dataMode } from "@/lib/data";

// The background worker's door. Vercel's daily cron calls it with GET; the app and the
// database safety net wake it with POST. It answers straight away (202) and works after
// responding, for up to about 4 minutes. If work is left, it wakes itself again.

export const maxDuration = 300;

function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  if (!secret) return false;
  const want = `Bearer ${secret}`;
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

async function handle(req: NextRequest) {
  if (!authorised(req)) return Response.json({ error: "Not allowed." }, { status: 401 });
  if (dataMode() === "sample") return Response.json({ ok: true, note: "sample mode" });
  const origin = req.nextUrl.origin;
  after(async () => {
    const { runWorker } = await import("@/lib/live/worker");
    const { kickWorker } = await import("@/lib/live/kick");
    try {
      const result = await runWorker();
      if (result.ran && result.remaining > 0) await kickWorker(origin);
    } catch (e) {
      console.error("worker failed", e);
    }
  });
  return Response.json({ accepted: true }, { status: 202 });
}

export const GET = handle;
export const POST = handle;

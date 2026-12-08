import { after, type NextRequest } from "next/server";
import { dataMode } from "@/lib/data";

export const maxDuration = 300;

// GET /api/runs/<id>  progress of one pull. While it is still going, each check also nudges
// the background worker, so a pull keeps moving even if a wake-up was missed.

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/runs/[id]">) {
  if (dataMode() === "sample") return Response.json({ error: "Sample mode." }, { status: 400 });
  const { id } = await ctx.params;
  const { getProgress } = await import("@/lib/live/runs");
  const progress = await getProgress(id);
  if (!progress) return Response.json({ error: "We couldn't find that pull." }, { status: 404 });
  if (progress.status === "queued" || progress.status === "running") {
    const { runWorkerHere } = await import("@/lib/live/kick");
    after(runWorkerHere);
  }
  return Response.json(progress, { headers: { "cache-control": "no-store" } });
}

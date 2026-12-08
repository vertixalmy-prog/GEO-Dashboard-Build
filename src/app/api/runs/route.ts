import { after, type NextRequest } from "next/server";
import { ASSISTANTS } from "@/lib/assistants";
import { USD_TO_MYR } from "@/lib/cost";
import { dataMode } from "@/lib/data";

// GET  /api/runs?client=<slug>  what a pull would cover and cost (shown in the confirm box)
// POST /api/runs {client, reason}  start a pull

const SAMPLE_MSG = "This is sample mode. Pulls start working once the database and API keys are set up.";

export async function GET(req: NextRequest) {
  if (dataMode() === "sample") return Response.json({ error: SAMPLE_MSG }, { status: 400 });
  const { previewPull, RunError } = await import("@/lib/live/runs");
  const slug = req.nextUrl.searchParams.get("client") ?? "";
  try {
    const p = await previewPull(slug);
    return Response.json({
      client: p.client.name,
      questions: p.client.prompts.length,
      repeats: p.client.schedule.repeats,
      answers: p.answers,
      assistants: p.assistants.map((a) => ASSISTANTS[a].label),
      skipped: p.skipped.map((a) => ASSISTANTS[a].label),
      estimatedCostUsd: p.estimatedCostUsd,
      estimatedCostMyr: Math.round(p.estimatedCostUsd * USD_TO_MYR),
    });
  } catch (e) {
    if (e instanceof RunError) return Response.json({ error: e.message }, { status: e.status });
    console.error("preview failed", e);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (dataMode() === "sample") return Response.json({ error: SAMPLE_MSG }, { status: 400 });
  const { startPull, RunError } = await import("@/lib/live/runs");
  const { kickWorker } = await import("@/lib/live/kick");
  let body: { client?: unknown; reason?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "The request was not understood. Please reload the page and try again." }, { status: 400 });
  }
  try {
    const run = await startPull(String(body.client ?? ""), String(body.reason ?? ""));
    const origin = req.nextUrl.origin;
    after(() => kickWorker(origin));
    return Response.json(run, { status: 201 });
  } catch (e) {
    if (e instanceof RunError) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
    console.error("start pull failed", e);
    return Response.json({ error: "We couldn't start the pull. Please try again in a minute." }, { status: 500 });
  }
}

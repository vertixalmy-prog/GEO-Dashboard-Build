import { getClientWebsite } from "@/lib/data";
import { checkSite, type ReadinessResult } from "@/lib/readiness/check";

// GET /api/readiness?client=<slug>
// Only checks the website saved on the client, never a URL from the request,
// so nobody can use this route to make our server fetch arbitrary addresses.

const TTL_MS = 6 * 60 * 60 * 1000; // results are reused for 6 hours
const cache = new Map<string, { at: number; result: ReadinessResult }>();
const inFlight = new Map<string, Promise<ReadinessResult>>();

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("client") ?? "";
  const website = await getClientWebsite(slug);
  if (!website) return Response.json({ error: "We could not find that client." }, { status: 404 });

  const hit = cache.get(slug);
  if (hit && Date.now() - hit.at < TTL_MS) return Response.json(hit.result);

  // If 20 people open the dashboard at once, run the check once and share it.
  let p = inFlight.get(slug);
  if (!p) {
    p = checkSite(website).finally(() => inFlight.delete(slug));
    inFlight.set(slug, p);
  }
  const result = await p;
  if (result.reachable) cache.set(slug, { at: Date.now(), result });
  return Response.json(result);
}

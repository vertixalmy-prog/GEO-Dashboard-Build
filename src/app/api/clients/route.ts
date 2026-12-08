import type { NextRequest } from "next/server";
import { validateNewClient, type NewClientForm } from "@/lib/clients/newClient";
import { dataMode } from "@/lib/data";

// POST /api/clients  {NewClientForm}  GEO admins add a client with its competitors and questions.

export async function POST(req: NextRequest) {
  if (dataMode() === "sample") return Response.json({ error: "Clients can't be added in sample mode." }, { status: 400 });
  let body: NewClientForm;
  try {
    body = (await req.json()) as NewClientForm;
  } catch {
    return Response.json({ error: "The request was not understood. Reload the page and try again." }, { status: 400 });
  }
  const { errors, client } = validateNewClient({
    ...body,
    competitors: Array.isArray(body?.competitors) ? body.competitors.slice(0, 10) : [],
  });
  if (!client) return Response.json({ error: "Some fields need fixing.", fields: errors }, { status: 400 });

  const { createClient } = await import("@/lib/live/clients");
  const { RunError } = await import("@/lib/live/runs");
  try {
    const { slug } = await createClient(client);
    return Response.json({ slug }, { status: 201 });
  } catch (e) {
    if (e instanceof RunError) return Response.json({ error: e.message }, { status: e.status });
    console.error("POST /api/clients", e);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

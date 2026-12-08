import "server-only";
import type { CleanClient } from "../clients/newClient";
import { adminClient, currentUser, userClient } from "../supabase/server";
import { RunError } from "./runs";

/** True when the signed-in person is a GEO admin. */
export async function isAdminUser(): Promise<boolean> {
  const sb = await userClient();
  const { data, error } = await sb.rpc("is_admin");
  return !error && data === true;
}

/** Saves a new client with its questions, and makes the person who added it the client lead. */
export async function createClient(c: CleanClient): Promise<{ slug: string }> {
  const user = await currentUser();
  if (!user) throw new RunError("Please sign in again.", 401);
  if (!(await isAdminUser())) throw new RunError("Only a GEO admin can add clients. Ask the GEO admin to add this one.", 403);

  const admin = adminClient();

  // Pick a free web address for the client: gamuda-land, then gamuda-land-2, and so on.
  const { data: taken } = await admin.from("clients").select("slug").like("slug", `${c.slug}%`);
  const used = new Set((taken ?? []).map((r) => r.slug as string));
  const { data: sameName } = await admin.from("clients").select("id").ilike("name", c.name.replace(/[%_\\]/g, "\\$&")).is("archived_at", null).limit(1);
  if (sameName?.length) throw new RunError(`A client called "${c.name}" already exists. Open it from the home page instead.`, 409);
  let slug = c.slug;
  for (let i = 2; used.has(slug); i++) slug = `${c.slug}-${i}`;

  const { data: row, error } = await admin
    .from("clients")
    .insert({
      slug,
      name: c.name,
      industry: c.industry,
      market: c.market,
      country_code: c.countryCode,
      website: c.website,
      brand: c.brand,
      competitors: c.competitors,
      key_messages: c.keyMessages,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (error || !row) {
    console.error("create client failed", error);
    throw new RunError(
      error?.code === "23505" ? "Someone just added a client with the same name. Reload the home page." : "Could not save the client. Please try again.",
      error?.code === "23505" ? 409 : 500,
    );
  }

  const { error: pErr } = await admin
    .from("prompts")
    .insert(c.questions.map((q) => ({ client_id: row.id, text: q.text, topic: q.topic, created_by: user.id })));
  if (pErr) {
    // Don't leave a half-made client behind.
    await admin.from("clients").delete().eq("id", row.id);
    console.error("create prompts failed", pErr);
    throw new RunError("Could not save the questions, so the client was not added. Please try again.", 500);
  }

  await admin.from("client_members").insert({ client_id: row.id, user_id: user.id, role: "lead" });
  await admin.from("audit_log").insert({
    user_id: user.id,
    client_id: row.id,
    action: "client.create",
    detail: { name: c.name, competitors: c.competitors.map((x) => x.name), questions: c.questions.length },
  });
  return { slug };
}

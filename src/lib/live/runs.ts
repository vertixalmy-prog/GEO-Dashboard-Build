import "server-only";
import { ASSISTANT_ORDER } from "../assistants";
import { estimateCost } from "../cost";
import { isConfigured } from "../providers";
import { adminClient, userClient } from "../supabase/server";
import { loadClient } from "./data";

// Starting a pull and reading its progress. Every check that protects cost happens here,
// on the server: who may start it, how often, and whether it fits the client's budget.

export const PULLS_PER_USER_PER_HOUR = 5;

export class RunError extends Error {
  constructor(
    message: string,
    public status: number,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export type RunStatus = "queued" | "running" | "done" | "partial" | "failed" | "cancelled";

export interface RunProgress {
  id: string;
  clientSlug: string;
  status: RunStatus;
  total: number;
  done: number;
  failed: number;
  estimatedCostUsd: number | null;
  costUsd: number;
  createdAt: string;
  finishedAt: string | null;
  /** Why answers failed, most common first (only once the pull has finished with failures). */
  problems: string[];
}

/** What a pull for this client would cover and cost right now. */
export async function previewPull(slug: string) {
  const sb = await userClient();
  const client = await loadClient(sb, slug);
  if (!client) throw new RunError("We couldn't find that client, or you don't have access to it.", 404);
  const assistants = ASSISTANT_ORDER.filter((a) => client.schedule.assistants.includes(a) && isConfigured(a));
  const skipped = client.schedule.assistants.filter((a) => !isConfigured(a));
  const est = estimateCost({ prompts: client.prompts.length, assistants, repeats: client.schedule.repeats, runsPerWeek: 0 });
  return { client, assistants, skipped, answers: est.answersPerRun, estimatedCostUsd: est.costPerRunUsd };
}

export async function startPull(slug: string, reason: string): Promise<RunProgress> {
  const sb = await userClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) throw new RunError("Please sign in again.", 401);

  const cleanReason = reason.trim().slice(0, 200);
  if (cleanReason.length < 3) {
    throw new RunError('Add a short reason or billing reference, for example "Monthly report, PO 1234".', 400);
  }

  const { client, assistants, skipped, answers, estimatedCostUsd } = await previewPull(slug);
  if (!client.prompts.length) throw new RunError("This client has no questions to ask yet. Add some questions first.", 400);
  if (!assistants.length) {
    throw new RunError("No AI assistants are set up yet. An admin needs to add at least one API key.", 503);
  }

  const admin = adminClient();

  // Rate limit: protects the budget from repeated clicks or a stuck script.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count: recent } = await admin
    .from("runs")
    .select("id", { count: "exact", head: true })
    .eq("triggered_by", user.id)
    .gte("created_at", since);
  if ((recent ?? 0) >= PULLS_PER_USER_PER_HOUR) {
    throw new RunError(`You've started ${PULLS_PER_USER_PER_HOUR} pulls in the last hour. Please wait a little and try again.`, 429);
  }

  // Monthly budget, if the client has one.
  const { data: budgetRow } = await admin.from("clients").select("monthly_budget_usd").eq("id", client.id).single();
  const budget = budgetRow?.monthly_budget_usd != null ? Number(budgetRow.monthly_budget_usd) : null;
  if (budget != null) {
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const { data: spent } = await admin
      .from("runs")
      .select("cost_usd, estimated_cost_usd, status")
      .eq("client_id", client.id)
      .gte("created_at", monthStart.toISOString());
    const used = (spent ?? []).reduce(
      (s, r) => s + Number(["queued", "running"].includes(r.status) ? (r.estimated_cost_usd ?? 0) : (r.cost_usd ?? 0)),
      0,
    );
    if (used + estimatedCostUsd > budget) {
      throw new RunError(
        `This pull (about US$${estimatedCostUsd.toFixed(2)}) would go over ${client.name}'s monthly budget of US$${budget.toFixed(2)} (US$${used.toFixed(2)} used so far). Ask the client lead to raise the budget.`,
        402,
      );
    }
  }

  const { data: run, error } = await admin
    .from("runs")
    .insert({
      client_id: client.id,
      kind: "on_demand",
      triggered_by: user.id,
      status: "queued",
      total_tasks: answers,
      reason: cleanReason,
      estimated_cost_usd: estimatedCostUsd,
    })
    .select("id, created_at")
    .single();
  if (error || !run) {
    if (error?.code === "23505") {
      const { data: active } = await admin
        .from("runs")
        .select("id")
        .eq("client_id", client.id)
        .in("status", ["queued", "running"])
        .maybeSingle();
      throw new RunError("A pull for this client is already running. You can follow its progress instead.", 409, {
        activeRunId: active?.id ?? null,
      });
    }
    throw new RunError("We couldn't start the pull. Please try again in a minute.", 500);
  }

  const tasks = client.prompts.flatMap((p) =>
    assistants.flatMap((a) =>
      Array.from({ length: client.schedule.repeats }, (_, i) => ({
        run_id: run.id,
        client_id: client.id,
        prompt_id: p.id,
        assistant: a,
        repeat: i + 1,
      })),
    ),
  );
  for (let i = 0; i < tasks.length; i += 500) {
    const { error: te } = await admin.from("run_tasks").insert(tasks.slice(i, i + 500));
    if (te) {
      await admin
        .from("runs")
        .update({ status: "failed", billing_status: "not_billable", finished_at: new Date().toISOString() })
        .eq("id", run.id);
      throw new RunError("We couldn't queue the questions. Nothing was charged. Please try again.", 500);
    }
  }

  await admin.from("audit_log").insert({
    user_id: user.id,
    client_id: client.id,
    action: "run.start",
    detail: { run_id: run.id, reason: cleanReason, estimated_cost_usd: estimatedCostUsd, assistants, skipped },
  });

  return {
    id: run.id,
    clientSlug: client.slug,
    status: "queued",
    total: answers,
    done: 0,
    failed: 0,
    estimatedCostUsd,
    costUsd: 0,
    createdAt: run.created_at,
    finishedAt: null,
    problems: [],
  };
}

/** Progress, read as the signed-in person so they only see runs for their clients. */
export async function getProgress(runId: string): Promise<RunProgress | null> {
  if (!/^[0-9a-f-]{36}$/i.test(runId)) return null;
  const sb = await userClient();
  const { data } = await sb
    .from("runs")
    .select("id, status, total_tasks, done_tasks, failed_tasks, estimated_cost_usd, cost_usd, created_at, finished_at, clients(slug)")
    .eq("id", runId)
    .maybeSingle();
  if (!data) return null;
  const c = data.clients as unknown as { slug: string } | null;
  // The user can see this run (RLS above), so it is safe to read its error messages with the admin client.
  let problems: string[] = [];
  if (["failed", "partial"].includes(data.status) && data.failed_tasks > 0) {
    const { data: errs } = await adminClient()
      .from("run_tasks")
      .select("assistant, last_error")
      .eq("run_id", runId)
      .eq("status", "failed")
      .limit(1000);
    const counts = new Map<string, number>();
    for (const e of errs ?? []) {
      const msg = `${e.last_error ?? "Unknown error."}`;
      counts.set(msg, (counts.get(msg) ?? 0) + 1);
    }
    problems = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m, n]) => `${m} (${n} answers)`);
  }
  return {
    problems,
    id: data.id,
    clientSlug: c?.slug ?? "",
    status: data.status as RunStatus,
    total: data.total_tasks,
    done: data.done_tasks,
    failed: data.failed_tasks,
    estimatedCostUsd: data.estimated_cost_usd != null ? Number(data.estimated_cost_usd) : null,
    costUsd: Number(data.cost_usd ?? 0),
    createdAt: data.created_at,
    finishedAt: data.finished_at,
  };
}

export interface BillingRow {
  runId: string;
  client: string;
  clientSlug: string;
  kind: string;
  reason: string | null;
  status: string;
  createdAt: string;
  finishedAt: string | null;
  answers: number;
  failed: number;
  estimatedCostUsd: number | null;
  costUsd: number;
  billingStatus: "unbilled" | "billed" | "not_billable";
  billingNote: string | null;
  requestedBy: string | null;
}

/** Every pull the person can see, newest first, for billing. */
export async function listPulls(limit = 200): Promise<BillingRow[]> {
  const sb = await userClient();
  const { data } = await sb.from("run_billing").select("*").order("created_at", { ascending: false }).limit(limit);
  return (data ?? []).map((r) => ({
    runId: r.run_id,
    client: r.client,
    clientSlug: r.client_slug,
    kind: r.kind,
    reason: r.reason,
    status: r.status,
    createdAt: r.created_at,
    finishedAt: r.finished_at,
    answers: r.done_tasks,
    failed: r.failed_tasks,
    estimatedCostUsd: r.estimated_cost_usd != null ? Number(r.estimated_cost_usd) : null,
    costUsd: Number(r.cost_usd ?? 0),
    billingStatus: r.billing_status,
    billingNote: r.billing_note,
    requestedBy: r.requested_by,
  }));
}

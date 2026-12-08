import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ASSISTANT_ORDER, ASSISTANTS, SCORING_COST_PER_ANSWER_USD } from "../assistants";
import { isConfigured, PROVIDERS } from "../providers";
import { backoffMs, ProviderError } from "../providers/http";
import { summariseRun, type RunSummary } from "../scoring/aggregate";
import { DEFAULT_ALERT_SETTINGS, detectAlerts, type AlertSettings } from "../scoring/alerts";
import { scoreAnswer } from "../scoring/score";
import { adminClient } from "../supabase/server";
import type { AssistantId, ClientConfig, Run } from "../types";
import { loadClient, toScored } from "./data";

// The background worker. It takes tasks (one question × one assistant × one repeat) from the
// queue, asks the assistant, scores the answer, saves it and updates the run's progress.
// Only one worker runs at a time (a lease in the database) to respect vendor rate limits.

const LEASE_SECONDS = 290;
const WORK_BUDGET_MS = 240_000; // stop taking new tasks after 4 minutes; Vercel allows 5

export interface WorkerResult {
  ran: boolean;
  processed: number;
  remaining: number;
}

export async function runWorker(): Promise<WorkerResult> {
  const sb = adminClient();
  const holder = randomUUID();
  const { data: got } = await sb.rpc("acquire_worker_lease", { p_holder: holder, p_seconds: LEASE_SECONDS });
  if (!got) return { ran: false, processed: 0, remaining: await remainingTasks(sb) };

  const deadline = Date.now() + WORK_BUDGET_MS;
  const ctx = new Context(sb);
  let processed = 0;
  try {
    const assistants = ASSISTANT_ORDER.filter(isConfigured);
    await Promise.all(
      assistants.map(async (a) => {
        while (Date.now() < deadline) {
          const { data: tasks, error } = await sb.rpc("claim_run_tasks", {
            p_assistant: a,
            p_limit: ASSISTANTS[a].maxConcurrency,
            p_lease_seconds: 180,
          });
          if (error) throw error;
          if (!tasks?.length) break;
          await Promise.all((tasks as Task[]).map((t) => processTask(ctx, t).then(() => processed++)));
        }
      }),
    );
    // Tasks for assistants with no API key can never run: fail them so the run can finish.
    for (const a of ASSISTANT_ORDER.filter((x) => !isConfigured(x))) {
      const { data: stuck } = await sb.from("run_tasks").select("run_id").eq("assistant", a).eq("status", "queued").limit(1000);
      for (const runId of new Set((stuck ?? []).map((r) => r.run_id as string))) {
        await sb.rpc("fail_assistant_tasks", {
          p_run_id: runId,
          p_assistant: a,
          p_error: `${ASSISTANTS[a].label} is not set up yet (no API key).`,
        });
        await finalizeIfComplete(ctx, runId);
      }
    }
  } finally {
    await sb.rpc("release_worker_lease", { p_holder: holder });
  }
  return { ran: true, processed, remaining: await remainingTasks(sb) };
}

async function remainingTasks(sb: SupabaseClient): Promise<number> {
  const { count } = await sb.from("run_tasks").select("id", { count: "exact", head: true }).in("status", ["queued", "running"]);
  return count ?? 0;
}

interface Task {
  id: number;
  run_id: string;
  client_id: string;
  prompt_id: string;
  assistant: AssistantId;
  repeat: number;
  attempts: number;
}

class Context {
  private clients = new Map<string, Promise<{ client: ClientConfig; countryCode: string } | undefined>>();
  private startedRuns = new Set<string>();
  constructor(readonly sb: SupabaseClient) {}

  client(clientId: string) {
    let p = this.clients.get(clientId);
    if (!p) {
      p = (async () => {
        const { data } = await this.sb.from("clients").select("slug, country_code").eq("id", clientId).maybeSingle();
        if (!data) return undefined;
        // Load all prompts, active or not, so an answer to a since-retired question still scores.
        const client = await loadClient(this.sb, data.slug);
        if (!client) return undefined;
        const { data: all } = await this.sb.from("prompts").select("id, text, topic").eq("client_id", clientId);
        client.prompts = (all ?? []).map((x) => ({ id: x.id, text: x.text, topic: x.topic }));
        return { client, countryCode: data.country_code ?? "MY" };
      })();
      this.clients.set(clientId, p);
    }
    return p;
  }

  async markStarted(runId: string) {
    if (this.startedRuns.has(runId)) return;
    this.startedRuns.add(runId);
    await this.sb.from("runs").update({ status: "running", started_at: new Date().toISOString() }).eq("id", runId).eq("status", "queued");
  }
}

async function processTask(ctx: Context, t: Task) {
  const { sb } = ctx;
  await ctx.markStarted(t.run_id);
  const loaded = await ctx.client(t.client_id);
  const prompt = loaded?.client.prompts.find((p) => p.id === t.prompt_id);
  if (!loaded || !prompt) {
    await sb.rpc("finish_task", { p_task_id: t.id, p_ok: false, p_cost: null, p_error: "Question or client no longer exists.", p_retry_after_seconds: null });
    return finalizeIfComplete(ctx, t.run_id);
  }
  try {
    const out = await PROVIDERS[t.assistant]({ prompt: prompt.text, market: loaded.client.market, countryCode: loaded.countryCode });
    const scored = scoreAnswer({ assistant: t.assistant, promptId: t.prompt_id, repeat: t.repeat, ...out }, loaded.client);
    const cost = ASSISTANTS[t.assistant].estCostPerAnswerUsd + SCORING_COST_PER_ANSWER_USD;
    const { error } = await sb.from("answers").upsert(
      {
        run_id: t.run_id,
        client_id: t.client_id,
        prompt_id: t.prompt_id,
        assistant: t.assistant,
        repeat: t.repeat,
        text: out.text,
        citations: out.citations,
        model: out.model,
        cost_usd: cost,
        scored: {
          mentions: scored.mentions,
          keyMessageHits: scored.keyMessageHits,
          sourceDomains: scored.sourceDomains,
          accuracyFlags: scored.accuracyFlags,
        },
      },
      { onConflict: "run_id,prompt_id,assistant,repeat" },
    );
    if (error) throw new ProviderError("Could not save the answer. We will retry.", "retry");
    await sb.rpc("finish_task", { p_task_id: t.id, p_ok: true, p_cost: cost, p_error: null, p_retry_after_seconds: null });
  } catch (e) {
    const err = e instanceof ProviderError ? e : new ProviderError((e as Error).message || "Unexpected error.", "retry");
    console.error(`[worker] ${t.assistant} task ${t.id} failed: ${err.message}`);
    if (err.kind === "config") {
      // A bad key will fail every call: stop this assistant for this run instead of paying for failures.
      await sb.rpc("fail_assistant_tasks", { p_run_id: t.run_id, p_assistant: t.assistant, p_error: err.message });
    } else {
      await sb.rpc("finish_task", {
        p_task_id: t.id,
        p_ok: false,
        p_cost: null,
        p_error: err.message,
        p_retry_after_seconds: err.kind === "retry" ? Math.ceil(backoffMs(t.attempts) / 1000) + 5 : null,
      });
    }
  }
  await finalizeIfComplete(ctx, t.run_id);
}

async function finalizeIfComplete(ctx: Context, runId: string) {
  const { sb } = ctx;
  const { data: run } = await sb
    .from("runs")
    .select("id, client_id, status, created_at, total_tasks, done_tasks, failed_tasks")
    .eq("id", runId)
    .maybeSingle();
  if (!run || !["queued", "running"].includes(run.status)) return;
  if (run.done_tasks + run.failed_tasks < run.total_tasks) return;

  const status = run.done_tasks === 0 || run.done_tasks < run.total_tasks * 0.5 ? "failed" : run.failed_tasks > 0 ? "partial" : "done";
  // Only one caller wins this update, so a run is finalised exactly once.
  const { data: claimed } = await sb
    .from("runs")
    .update({ status, finished_at: new Date().toISOString() })
    .eq("id", runId)
    .in("status", ["queued", "running"])
    .select("id");
  if (!claimed?.length || status === "failed") return;

  const loaded = await ctx.client(run.client_id);
  if (!loaded) return;
  const answers = await loadAllAnswers(sb, runId);
  const fullRun: Run = {
    id: run.id,
    clientId: run.client_id,
    startedAt: run.created_at,
    finishedAt: new Date().toISOString(),
    status,
    answers,
    isSample: false,
  };
  // Score against the questions that were active for this run.
  const askedIds = new Set(answers.map((a) => a.promptId));
  const clientForRun = { ...loaded.client, prompts: loaded.client.prompts.filter((p) => askedIds.has(p.id)) };
  const summary: RunSummary = { ...summariseRun(fullRun, clientForRun), errors: run.failed_tasks };
  await sb.from("runs").update({ summary }).eq("id", runId);

  // Alerts: compare with earlier runs.
  const { data: prev } = await sb
    .from("runs")
    .select("summary")
    .eq("client_id", run.client_id)
    .in("status", ["done", "partial"])
    .not("summary", "is", null)
    .neq("id", runId)
    .order("created_at", { ascending: false })
    .limit(4);
  const { data: cRow } = await sb.from("clients").select("alert_settings").eq("id", run.client_id).maybeSingle();
  const settings: AlertSettings = { ...DEFAULT_ALERT_SETTINGS, ...(cRow?.alert_settings ?? {}) };
  const history = [...((prev ?? []).map((p) => p.summary as RunSummary).reverse()), summary];
  const alerts = detectAlerts(history, fullRun, settings);
  if (alerts.length) {
    await sb.from("alerts").insert(
      alerts.map((a) => ({
        client_id: run.client_id,
        run_id: runId,
        kind: a.kind,
        severity: a.severity,
        title: a.title,
        detail: a.detail,
        prompt_ids: a.promptIds,
      })),
    );
  }
}

async function loadAllAnswers(sb: SupabaseClient, runId: string) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await sb
      .from("answers")
      .select("run_id, prompt_id, assistant, repeat, text, citations, model, cost_usd, error, scored")
      .eq("run_id", runId)
      .order("id")
      .range(from, from + 999);
    out.push(...(data ?? []).map(toScored));
    if (!data || data.length < 1000) break;
  }
  return out;
}

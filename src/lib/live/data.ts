import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildDashboard, type ActiveRun, type ClientCard, type Dashboard, type QuestionView } from "../data";
import type { RunSummary } from "../scoring/aggregate";
import type { Alert } from "../scoring/alerts";
import { userClient } from "../supabase/server";
import type { AssistantId, Brand, ClientConfig, ScoredAnswer } from "../types";

// Live data from Supabase, read as the signed-in person (row-level security applies).

export interface ClientRow {
  id: string;
  slug: string;
  name: string;
  industry: string;
  market: string;
  country_code: string;
  website: string;
  brand: Brand;
  competitors: Brand[];
  key_messages: string[];
  schedule: { runsPerWeek: number; repeats: number; assistants: AssistantId[] };
}
export interface PromptRow {
  id: string;
  text: string;
  topic: string;
}

export function toClientConfig(c: ClientRow, prompts: PromptRow[]): ClientConfig {
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    industry: c.industry,
    market: c.market,
    website: c.website,
    brand: c.brand,
    competitors: c.competitors,
    keyMessages: c.key_messages ?? [],
    schedule: c.schedule,
    prompts: prompts.map((p) => ({ id: p.id, text: p.text, topic: p.topic })),
  };
}

const CLIENT_COLS = "id, slug, name, industry, market, country_code, website, brand, competitors, key_messages, schedule";

export async function loadClient(sb: SupabaseClient, slug: string): Promise<ClientConfig | undefined> {
  const { data: c } = await sb.from("clients").select(CLIENT_COLS).eq("slug", slug).is("archived_at", null).maybeSingle();
  if (!c) return undefined;
  const { data: prompts } = await sb
    .from("prompts")
    .select("id, text, topic, code, created_at")
    .eq("client_id", c.id)
    .eq("active", true)
    .order("code", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  return toClientConfig(c as ClientRow, (prompts ?? []) as PromptRow[]);
}

interface RunRow {
  id: string;
  client_id: string;
  status: string;
  created_at: string;
  total_tasks: number;
  done_tasks: number;
  failed_tasks: number;
  summary: RunSummary | null;
}

async function loadHistory(sb: SupabaseClient, clientId: string, limit = 8): Promise<RunRow[]> {
  const { data } = await sb
    .from("runs")
    .select("id, client_id, status, created_at, total_tasks, done_tasks, failed_tasks, summary")
    .eq("client_id", clientId)
    .in("status", ["done", "partial"])
    .not("summary", "is", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as RunRow[]).reverse();
}

async function loadActiveRun(sb: SupabaseClient, clientId: string): Promise<ActiveRun | null> {
  const { data } = await sb
    .from("runs")
    .select("id, status, total_tasks, done_tasks, failed_tasks")
    .eq("client_id", clientId)
    .in("status", ["queued", "running"])
    .maybeSingle();
  return data ? { id: data.id, status: data.status, total: data.total_tasks, done: data.done_tasks, failed: data.failed_tasks } : null;
}

export async function listClientCardsLive(): Promise<ClientCard[]> {
  const sb = await userClient();
  const [clientsRes, promptsRes] = await Promise.all([
    sb.from("clients").select(CLIENT_COLS).is("archived_at", null).order("name"),
    sb.from("prompts").select("id, text, topic, client_id, code").eq("active", true).order("code", { ascending: true, nullsFirst: false }),
  ]);
  // Fail loudly: an empty list here would wrongly tell people they have no clients.
  if (clientsRes.error) throw new Error(`Could not load clients from the database: ${clientsRes.error.message}`);
  const allPrompts = (promptsRes.data ?? []) as (PromptRow & { client_id: string })[];
  // One small set of queries per client, all at the same time rather than one after another.
  return Promise.all(
    ((clientsRes.data ?? []) as ClientRow[]).map(async (row) => {
      const history = await loadHistory(sb, row.id, 2);
      const latestId = history[history.length - 1]?.id;
      let urgent = 0;
      if (latestId) {
        const { count } = await sb
          .from("alerts")
          .select("id", { count: "exact", head: true })
          .eq("run_id", latestId)
          .in("severity", ["critical", "serious"])
          .is("acknowledged_at", null);
        urgent = count ?? 0;
      }
      return {
        client: toClientConfig(row, allPrompts.filter((p) => p.client_id === row.id)),
        latest: history[history.length - 1]?.summary ?? null,
        previous: history.length > 1 ? history[history.length - 2].summary : null,
        urgentAlerts: urgent,
      };
    }),
  );
}

export async function getDashboardLive(slug: string): Promise<Dashboard | undefined> {
  const sb = await userClient();
  const client = await loadClient(sb, slug);
  if (!client) return undefined;
  const [history, activeRun] = await Promise.all([loadHistory(sb, client.id), loadActiveRun(sb, client.id)]);
  const latestId = history[history.length - 1]?.id;
  let alerts: Alert[] = [];
  if (latestId) {
    const { data } = await sb.from("alerts").select("kind, severity, title, detail, prompt_ids").eq("run_id", latestId);
    const order = { critical: 0, serious: 1, warning: 2, good: 3 } as Record<string, number>;
    alerts = (data ?? [])
      .map((a) => ({ kind: a.kind, severity: a.severity, title: a.title, detail: a.detail, promptIds: a.prompt_ids ?? [] }) as Alert)
      .sort((a, b) => order[a.severity] - order[b.severity]);
  }
  return buildDashboard(
    client,
    history.map((h) => h.summary!).filter(Boolean),
    alerts,
    activeRun,
  );
}

interface AnswerRow {
  run_id: string;
  prompt_id: string;
  assistant: AssistantId;
  repeat: number;
  text: string;
  citations: { url: string; title?: string }[];
  model: string | null;
  cost_usd: number | null;
  error: string | null;
  scored: Pick<ScoredAnswer, "mentions" | "keyMessageHits" | "sourceDomains" | "accuracyFlags"> | null;
}

export function toScored(a: AnswerRow): ScoredAnswer {
  return {
    assistant: a.assistant,
    promptId: a.prompt_id,
    repeat: a.repeat,
    text: a.text,
    citations: a.citations ?? [],
    model: a.model ?? "",
    costUsd: a.cost_usd ?? undefined,
    error: a.error ?? undefined,
    mentions: a.scored?.mentions ?? [],
    keyMessageHits: a.scored?.keyMessageHits ?? [],
    sourceDomains: a.scored?.sourceDomains ?? [],
    accuracyFlags: a.scored?.accuracyFlags ?? [],
  };
}

const ANSWER_COLS = "run_id, prompt_id, assistant, repeat, text, citations, model, cost_usd, error, scored";

export async function getQuestionLive(slug: string, promptId: string): Promise<QuestionView | undefined> {
  const sb = await userClient();
  const client = await loadClient(sb, slug);
  const prompt = client?.prompts.find((p) => p.id === promptId);
  if (!client || !prompt) return undefined;
  const history = await loadHistory(sb, client.id, 2);
  const latest = history[history.length - 1];
  const prev = history.length > 1 ? history[history.length - 2] : null;
  if (!latest) return undefined;
  const { data } = await sb
    .from("answers")
    .select(ANSWER_COLS)
    .eq("prompt_id", promptId)
    .in("run_id", [latest.id, prev?.id].filter(Boolean) as string[]);
  const rows = ((data ?? []) as AnswerRow[]).map((a) => ({ run: a.run_id, a: toScored(a) }));
  return {
    client,
    prompt,
    runStartedAt: latest.created_at,
    prevRunStartedAt: prev?.created_at ?? null,
    answers: rows.filter((r) => r.run === latest.id).map((r) => r.a),
    prevAnswers: rows.filter((r) => r.run === prev?.id).map((r) => r.a),
    stats: latest.summary?.byPrompt.find((p) => p.promptId === promptId),
    prevStats: prev?.summary?.byPrompt.find((p) => p.promptId === promptId),
    isSample: false,
  };
}

export async function getClientWebsiteLive(slug: string): Promise<string | undefined> {
  const sb = await userClient();
  const { data } = await sb.from("clients").select("website").eq("slug", slug).maybeSingle();
  return data?.website;
}

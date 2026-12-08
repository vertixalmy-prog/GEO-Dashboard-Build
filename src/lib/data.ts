import { PILOT_CLIENTS } from "./clients/seed";
import { estimateCost, type CostEstimate } from "./cost";
import { mockAnswer } from "./providers/mock";
import { summariseRun, type PromptStats, type RunSummary } from "./scoring/aggregate";
import { detectAlerts, type Alert } from "./scoring/alerts";
import { fixesFromAnswers, type Fix } from "./scoring/fixes";
import { scoreAnswer } from "./scoring/score";
import { isLive } from "./supabase/env";
import type { ClientConfig, PromptDef, Run, ScoredAnswer } from "./types";

// Data access for the screens. Sample mode builds data in memory; live mode reads Supabase
// as the signed-in person, so row-level security decides which clients they see.

export const dataMode = (): "sample" | "live" => (isLive() ? "live" : "sample");

export interface ActiveRun {
  id: string;
  status: string;
  total: number;
  done: number;
  failed: number;
}

export interface Dashboard {
  client: ClientConfig;
  history: RunSummary[];
  latest: RunSummary | null;
  previous: RunSummary | null;
  alerts: Alert[];
  fixes: Fix[];
  cost: CostEstimate;
  activeRun: ActiveRun | null;
}

export interface QuestionView {
  client: ClientConfig;
  prompt: PromptDef;
  runStartedAt: string;
  prevRunStartedAt: string | null;
  answers: ScoredAnswer[];
  prevAnswers: ScoredAnswer[];
  stats: PromptStats | undefined;
  prevStats: PromptStats | undefined;
  isSample: boolean;
}

export function costFor(client: ClientConfig): CostEstimate {
  return estimateCost({
    prompts: client.prompts.length,
    assistants: client.schedule.assistants,
    repeats: client.schedule.repeats,
    runsPerWeek: client.schedule.runsPerWeek,
  });
}

export function buildDashboard(client: ClientConfig, history: RunSummary[], alerts: Alert[], activeRun: ActiveRun | null): Dashboard {
  const latest = history.length ? history[history.length - 1] : null;
  return {
    client,
    history,
    latest,
    previous: history.length > 1 ? history[history.length - 2] : null,
    alerts,
    fixes: latest ? fixesFromAnswers(latest, client) : [],
    cost: costFor(client),
    activeRun,
  };
}

// ---------------- Sample mode ----------------

const SAMPLE_RUN_DATES = ["2026-11-24T01:00:00Z", "2026-12-01T01:00:00Z", "2026-12-08T01:00:00Z"];

/** Made-up movement between runs so trends and alerts have something to show. */
const SAMPLE_DRIFT: Record<string, Record<string, number>[]> = {
  c_novartis_my: [{}, { Novartis: 0.03 }, { AstraZeneca: 0.25, Novartis: -0.06, keyMessage: 0.1 }],
  c_gamuda_land: [{}, { "S P Setia": 0.05 }, { "Gamuda Land": -0.2, "Eco World": 0.12 }],
};

export function buildSampleRuns(client: ClientConfig): Run[] {
  return SAMPLE_RUN_DATES.map((startedAt, runIndex) => ({
    id: `${client.slug}-run-${runIndex + 1}`,
    clientId: client.id,
    startedAt,
    finishedAt: new Date(new Date(startedAt).getTime() + 7 * 60_000).toISOString(),
    status: "done" as const,
    isSample: true,
    answers: client.prompts.flatMap((p) =>
      client.schedule.assistants.flatMap((a) =>
        Array.from({ length: client.schedule.repeats }, (_, i) =>
          scoreAnswer(mockAnswer(client, p, a, i + 1, { runIndex, drift: SAMPLE_DRIFT[client.id]?.[runIndex] }), client),
        ),
      ),
    ),
  }));
}

const sampleCache = new Map<string, { runs: Run[]; dash: Dashboard }>();
function sample(slug: string) {
  const hit = sampleCache.get(slug);
  if (hit) return hit;
  const client = PILOT_CLIENTS.find((c) => c.slug === slug);
  if (!client) return undefined;
  const runs = buildSampleRuns(client);
  const history = runs.map((r) => summariseRun(r, client));
  const dash = buildDashboard(client, history, detectAlerts(history, runs[runs.length - 1]), null);
  const v = { runs, dash };
  sampleCache.set(slug, v);
  return v;
}

// ---------------- Public API ----------------

export interface ClientCard {
  client: ClientConfig;
  latest: RunSummary | null;
  previous: RunSummary | null;
  urgentAlerts: number;
}

export async function listClientCards(): Promise<ClientCard[]> {
  if (isLive()) return (await import("./live/data")).listClientCardsLive();
  return PILOT_CLIENTS.map((c) => {
    const d = sample(c.slug)!.dash;
    return {
      client: c,
      latest: d.latest,
      previous: d.previous,
      urgentAlerts: d.alerts.filter((a) => a.severity === "critical" || a.severity === "serious").length,
    };
  });
}

export async function listClients(): Promise<ClientConfig[]> {
  return (await listClientCards()).map((c) => c.client);
}

export async function getDashboard(slug: string): Promise<Dashboard | undefined> {
  if (isLive()) return (await import("./live/data")).getDashboardLive(slug);
  return sample(slug)?.dash;
}

export async function getQuestion(slug: string, promptId: string): Promise<QuestionView | undefined> {
  if (isLive()) return (await import("./live/data")).getQuestionLive(slug, promptId);
  const s = sample(slug);
  const prompt = s?.dash.client.prompts.find((p) => p.id === promptId);
  if (!s || !prompt) return undefined;
  const run = s.runs[s.runs.length - 1];
  const prev = s.runs[s.runs.length - 2] ?? null;
  return {
    client: s.dash.client,
    prompt,
    runStartedAt: run.startedAt,
    prevRunStartedAt: prev?.startedAt ?? null,
    answers: run.answers.filter((a) => a.promptId === promptId),
    prevAnswers: prev?.answers.filter((a) => a.promptId === promptId) ?? [],
    stats: s.dash.latest?.byPrompt.find((p) => p.promptId === promptId),
    prevStats: s.dash.previous?.byPrompt.find((p) => p.promptId === promptId),
    isSample: true,
  };
}

/** Clients the readiness check may look at. Uses the saved website only. */
export async function getClientWebsite(slug: string): Promise<string | undefined> {
  if (isLive()) return (await import("./live/data")).getClientWebsiteLive(slug);
  return PILOT_CLIENTS.find((c) => c.slug === slug)?.website;
}

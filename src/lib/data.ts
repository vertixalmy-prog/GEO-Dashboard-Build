import { PILOT_CLIENTS } from "./clients/seed";
import { estimateCost, type CostEstimate } from "./cost";
import { mockAnswer } from "./providers/mock";
import { summariseRun, type RunSummary } from "./scoring/aggregate";
import { detectAlerts, type Alert } from "./scoring/alerts";
import { fixesFromAnswers, type Fix } from "./scoring/fixes";
import { scoreAnswer } from "./scoring/score";
import type { ClientConfig, Run } from "./types";

// Data access. Slice 1 serves sample data built in memory.
// Slice 2 swaps these functions to read from Supabase; the screens do not change.

export const DATA_MODE: "sample" | "live" = process.env.NEXT_PUBLIC_SUPABASE_URL ? "live" : "sample";

const SAMPLE_RUN_DATES = ["2026-11-24T01:00:00Z", "2026-12-01T01:00:00Z", "2026-12-08T01:00:00Z"];

/** Made-up movement between runs so trends and alerts have something to show. */
const SAMPLE_DRIFT: Record<string, Record<string, number>[]> = {
  c_novartis_my: [{}, { Novartis: 0.03 }, { AstraZeneca: 0.25, Novartis: -0.06, keyMessage: 0.1 }],
  c_gamuda_land: [{}, { "S P Setia": 0.05 }, { "Gamuda Land": -0.2, "Eco World": 0.12 }],
};

export function buildSampleRuns(client: ClientConfig): Run[] {
  return SAMPLE_RUN_DATES.map((startedAt, runIndex) => {
    const answers = client.prompts.flatMap((p) =>
      client.schedule.assistants.flatMap((a) =>
        Array.from({ length: client.schedule.repeats }, (_, i) =>
          scoreAnswer(
            mockAnswer(client, p, a, i + 1, { runIndex, drift: SAMPLE_DRIFT[client.id]?.[runIndex] }),
            client,
          ),
        ),
      ),
    );
    return {
      id: `${client.slug}-run-${runIndex + 1}`,
      clientId: client.id,
      startedAt,
      finishedAt: new Date(new Date(startedAt).getTime() + 7 * 60_000).toISOString(),
      status: "done" as const,
      answers,
      isSample: true,
    };
  });
}

export interface Dashboard {
  client: ClientConfig;
  runs: Run[];
  history: RunSummary[];
  latest: RunSummary;
  previous: RunSummary | null;
  alerts: Alert[];
  fixes: Fix[];
  cost: CostEstimate;
}

const cache = new Map<string, Dashboard>();

export function listClients(): ClientConfig[] {
  return PILOT_CLIENTS;
}

export function getClient(slug: string): ClientConfig | undefined {
  return PILOT_CLIENTS.find((c) => c.slug === slug);
}

export function getDashboard(slug: string): Dashboard | undefined {
  const hit = cache.get(slug);
  if (hit) return hit;
  const client = getClient(slug);
  if (!client) return undefined;
  const runs = buildSampleRuns(client);
  const history = runs.map((r) => summariseRun(r, client));
  const latest = history[history.length - 1];
  const dash: Dashboard = {
    client,
    runs,
    history,
    latest,
    previous: history.length > 1 ? history[history.length - 2] : null,
    alerts: detectAlerts(history, runs[runs.length - 1]),
    fixes: fixesFromAnswers(latest, client),
    cost: estimateCost({
      prompts: client.prompts.length,
      assistants: client.schedule.assistants,
      repeats: client.schedule.repeats,
      runsPerWeek: client.schedule.runsPerWeek,
    }),
  };
  cache.set(slug, dash);
  return dash;
}

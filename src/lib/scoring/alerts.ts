import type { Run } from "../types";
import type { RunSummary } from "./aggregate";

export interface AlertSettings {
  /** Share of model change, in percentage points, that counts as a big shift. */
  shareShiftPts: number;
  /** How many past runs to average for the baseline. */
  baselineRuns: number;
  /** Number of prompts that must turn negative before we alert. */
  negativePrompts: number;
  /** A new source must be cited in at least this % of answers to count. */
  newSourceMinRate: number;
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  shareShiftPts: 10,
  baselineRuns: 4,
  negativePrompts: 2,
  newSourceMinRate: 5,
};

export type AlertKind =
  | "share_shift"
  | "dropped_from_top3"
  | "negative_sentiment"
  | "accuracy"
  | "competitor_overtook"
  | "new_source";

export interface Alert {
  kind: AlertKind;
  severity: "critical" | "serious" | "warning" | "good";
  title: string;
  detail: string;
  /** Prompts to open to see before/after answers. */
  promptIds: string[];
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Compare the latest run with the average of the runs before it.
 * `history` is oldest first and must include the latest run as its last item.
 */
export function detectAlerts(
  history: RunSummary[],
  latestRun: Run | null,
  settings: AlertSettings = DEFAULT_ALERT_SETTINGS,
): Alert[] {
  const alerts: Alert[] = [];
  const latest = history[history.length - 1];
  if (!latest) return alerts;
  const base = history.slice(Math.max(0, history.length - 1 - settings.baselineRuns), history.length - 1);

  // Accuracy issues can be flagged from a single run.
  if (latestRun) {
    const flagged = latestRun.answers.filter((a) => a.accuracyFlags.length > 0);
    if (flagged.length > 0) {
      alerts.push({
        kind: "accuracy",
        severity: "critical",
        title: `AI said something wrong about the client in ${flagged.length} answer${flagged.length > 1 ? "s" : ""}`,
        detail: Array.from(new Set(flagged.flatMap((a) => a.accuracyFlags))).slice(0, 3).join(" "),
        promptIds: Array.from(new Set(flagged.map((a) => a.promptId))),
      });
    }
  }

  if (base.length === 0) return alerts; // first run: nothing to compare against

  const client = latest.brands.find((b) => b.isClient)!;
  const baseShare = (brand: string) => mean(base.map((s) => s.brands.find((b) => b.brand === brand)?.shareOfModel ?? 0));
  const clientBase = baseShare(client.brand);
  const delta = client.shareOfModel - clientBase;
  const label = base.length === 1 ? "the previous run" : `the average of the last ${base.length} runs`;

  if (Math.abs(delta) >= settings.shareShiftPts) {
    alerts.push({
      kind: "share_shift",
      severity: delta < 0 ? "serious" : "good",
      title: `Share of model ${delta < 0 ? "fell" : "rose"} ${r1(Math.abs(delta))} points`,
      detail: `${client.brand} now has ${client.shareOfModel}% of brand mentions, compared with ${r1(clientBase)}% in ${label}.`,
      promptIds: [],
    });
  }

  for (const comp of latest.brands.filter((b) => !b.isClient)) {
    const before = baseShare(comp.brand);
    if (comp.shareOfModel > client.shareOfModel && before <= clientBase) {
      alerts.push({
        kind: "competitor_overtook",
        severity: "serious",
        title: `${comp.brand} overtook ${client.brand}`,
        detail: `${comp.brand} now has ${comp.shareOfModel}% share of model against ${client.brand}'s ${client.shareOfModel}%. In ${label} it was ${r1(before)}% against ${r1(clientBase)}%.`,
        promptIds: [],
      });
    }
  }

  const dropped: string[] = [];
  const turnedNegative: string[] = [];
  for (const p of latest.byPrompt) {
    const prev = base.map((s) => s.byPrompt.find((x) => x.promptId === p.promptId)).filter((x) => !!x);
    if (prev.length === 0) continue;
    const usuallyTop3 = prev.every((x) => x.clientMentionRate >= 50 && x.clientAvgPosition !== null && x.clientAvgPosition <= 3);
    const nowOut = p.clientMentionRate < 50 || p.clientAvgPosition === null || p.clientAvgPosition > 3;
    if (usuallyTop3 && nowOut) dropped.push(p.promptId);

    const wasNegative = prev.some((x) => x.clientSentiment.negative > x.clientSentiment.positive);
    const isNegative = p.clientSentiment.negative > p.clientSentiment.positive;
    if (isNegative && !wasNegative) turnedNegative.push(p.promptId);
  }
  if (dropped.length) {
    alerts.push({
      kind: "dropped_from_top3",
      severity: "serious",
      title: `${client.brand} dropped out of the top 3 on ${dropped.length} question${dropped.length > 1 ? "s" : ""}`,
      detail: "These are questions where the client was usually named in the first three brands.",
      promptIds: dropped,
    });
  }
  if (turnedNegative.length >= settings.negativePrompts) {
    alerts.push({
      kind: "negative_sentiment",
      severity: "serious",
      title: `Tone turned negative on ${turnedNegative.length} questions`,
      detail: `AI answers about ${client.brand} are now more negative than positive on these questions.`,
      promptIds: turnedNegative,
    });
  }

  const seen = new Set(base.flatMap((s) => s.sources.map((x) => x.domain)));
  const fresh = latest.sources.filter((s) => !seen.has(s.domain) && s.citationRate >= settings.newSourceMinRate);
  for (const s of fresh.slice(0, 3)) {
    alerts.push({
      kind: "new_source",
      severity: "warning",
      title: `New source AI relies on: ${s.domain}`,
      detail: `Cited in ${s.citationRate}% of answers this run and never before. Check what it says about ${client.brand}.`,
      promptIds: [],
    });
  }

  const order = { critical: 0, serious: 1, warning: 2, good: 3 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

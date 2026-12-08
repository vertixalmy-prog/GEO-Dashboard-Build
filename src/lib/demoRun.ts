// Pretend pulls for sample/demo mode: no database, no AI calls, no cost.
// The pull's id carries its start time, so progress can be worked out on any server.

import { ASSISTANTS } from "./assistants";
import { PILOT_CLIENTS } from "./clients/seed";
import { USD_TO_MYR } from "./cost";
import { costFor } from "./data";

export const DEMO_SECONDS = 40;

export function demoPreview(slug: string) {
  const c = PILOT_CLIENTS.find((x) => x.slug === slug);
  if (!c) return null;
  const cost = costFor(c);
  return {
    client: c.name,
    questions: c.prompts.length,
    repeats: c.schedule.repeats,
    answers: cost.answersPerRun,
    assistants: c.schedule.assistants.map((a) => ASSISTANTS[a].label),
    skipped: [] as string[],
    estimatedCostUsd: cost.costPerRunUsd,
    estimatedCostMyr: Math.round(cost.costPerRunUsd * USD_TO_MYR),
    demo: true,
  };
}

export function demoRunId(slug: string, now = Date.now()) {
  return `demo-${now}-${slug}`;
}

export function demoProgress(id: string, now = Date.now()) {
  const m = /^demo-(\d{13})-([a-z0-9-]{2,60})$/.exec(id);
  if (!m) return null;
  const p = demoPreview(m[2]);
  if (!p) return null;
  const started = Number(m[1]);
  const t = Math.max(0, (now - started) / 1000);
  const queued = t < 3;
  const frac = Math.min(1, Math.max(0, (t - 3) / (DEMO_SECONDS - 3)));
  const handled = Math.round(p.answers * frac);
  const done = frac >= 1;
  return {
    id,
    clientSlug: m[2],
    status: queued ? "queued" : done ? "done" : "running",
    total: p.answers,
    done: handled,
    failed: 0,
    estimatedCostUsd: p.estimatedCostUsd,
    costUsd: 0,
    createdAt: new Date(started).toISOString(),
    finishedAt: done ? new Date(started + DEMO_SECONDS * 1000).toISOString() : null,
    problems: [] as string[],
    demo: true,
  };
}

import { ASSISTANTS, SCORING_COST_PER_ANSWER_USD } from "./assistants";
import type { AssistantId } from "./types";

export const WEEKS_PER_MONTH = 52 / 12; // 4.33

/** USD to MYR. Update when the rate moves a lot; this is only for estimates. */
export const USD_TO_MYR = 4.4;

export interface CostInput {
  prompts: number;
  assistants: AssistantId[];
  repeats: number;
  runsPerWeek: number;
  /** Extra on-demand runs per month, on top of the schedule. */
  extraRunsPerMonth?: number;
}

export interface CostEstimate {
  answersPerRun: number;
  costPerRunUsd: number;
  runsPerMonth: number;
  monthlyUsd: number;
  monthlyMyr: number;
  byAssistant: { id: AssistantId; label: string; monthlyUsd: number }[];
}

/**
 * Running cost = prompts × assistants × repeats × runs.
 * Each answer also costs a small amount to score.
 */
export function estimateCost(input: CostInput): CostEstimate {
  const prompts = Math.max(0, Math.floor(input.prompts));
  const repeats = Math.max(1, Math.floor(input.repeats));
  const runsPerMonth = Math.max(0, input.runsPerWeek) * WEEKS_PER_MONTH + Math.max(0, input.extraRunsPerMonth ?? 0);

  const byAssistant = input.assistants.map((id) => {
    const perAnswer = ASSISTANTS[id].estCostPerAnswerUsd + SCORING_COST_PER_ANSWER_USD;
    return { id, label: ASSISTANTS[id].label, monthlyUsd: round2(perAnswer * prompts * repeats * runsPerMonth) };
  });

  const answersPerRun = prompts * repeats * input.assistants.length;
  const costPerRunUsd = round2(
    input.assistants.reduce(
      (sum, id) => sum + (ASSISTANTS[id].estCostPerAnswerUsd + SCORING_COST_PER_ANSWER_USD) * prompts * repeats,
      0,
    ),
  );
  const monthlyUsd = round2(costPerRunUsd * runsPerMonth);
  return {
    answersPerRun,
    costPerRunUsd,
    runsPerMonth: round2(runsPerMonth),
    monthlyUsd,
    monthlyMyr: Math.round(monthlyUsd * USD_TO_MYR),
    byAssistant,
  };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

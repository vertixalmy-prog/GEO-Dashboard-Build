import { ASSISTANTS } from "../assistants";
import type { ReadinessCheck } from "../readiness/check";
import type { ClientConfig } from "../types";
import type { RunSummary } from "./aggregate";

export interface Fix {
  id: string;
  priority: "High" | "Medium" | "Low";
  /** Who usually does this work. */
  owner: "Web team" | "PR and media" | "Content" | "Account lead";
  title: string;
  why: string;
  action: string;
  /** Higher sorts first. */
  score: number;
}

const PRIORITY_SCORE = { High: 300, Medium: 200, Low: 100 };

/** Turn what the AI answers show into a prioritised to-do list. */
export function fixesFromAnswers(summary: RunSummary, client: ClientConfig): Fix[] {
  const fixes: Fix[] = [];
  const me = summary.brands.find((b) => b.isClient)!;
  const leader = [...summary.brands].sort((a, b) => b.shareOfModel - a.shareOfModel)[0];

  // 1. Questions where competitors are named and the client is not.
  const gaps = summary.byPrompt
    .filter((p) => p.leader && p.clientMentionRate < 34 && p.leader.mentionRate >= 50)
    .sort((a, b) => b.leader!.mentionRate - a.leader!.mentionRate);
  if (gaps.length) {
    const topics = Array.from(new Set(gaps.map((g) => g.topic)));
    fixes.push({
      id: "gap-prompts",
      priority: gaps.length >= 5 ? "High" : "Medium",
      owner: "Content",
      title: `Fill content gaps on ${gaps.length} questions where competitors are named and ${client.brand.name} is not`,
      why: `For example: "${gaps[0].text}" names ${gaps[0].leader!.brand} in ${gaps[0].leader!.mentionRate}% of answers and ${client.brand.name} in ${gaps[0].clientMentionRate}%. Topics: ${topics.join(", ")}.`,
      action: "Publish clear, factual pages or articles that answer these questions directly, and pitch the same facts to the outlets AI cites (see sources).",
      score: 0,
    });
  }

  // 2. Sources that cite competitors but not the client: PR targets.
  // A source is a PR target when it is cited relatively more often in answers that
  // leave the client out than in answers that include the client.
  const rate = (n: number, d: number) => (d ? n / d : 0);
  const prTargets = summary.sources
    .filter((s) => s.kind === "news and media" || s.kind === "property portal" || s.kind === "reference")
    .filter((s) => s.withCompetitorOnly >= 3)
    .filter((s) => rate(s.withCompetitorOnly, summary.answersCompetitorOnly) > 1.15 * rate(s.withClient, summary.answersWithClient))
    .slice(0, 4);
  if (prTargets.length) {
    fixes.push({
      id: "pr-targets",
      priority: "High",
      owner: "PR and media",
      title: `Get ${client.brand.name} into the sources AI trusts: ${prTargets.map((s) => s.domain).join(", ")}`,
      why: `AI cites these sites in answers that name competitors but not ${client.brand.name}.`,
      action: "Prioritise these outlets for earned media, op-eds and data stories. Coverage here feeds directly into AI answers.",
      score: 0,
    });
  }

  // 3. Key message not coming through.
  for (const km of summary.keyMessages) {
    if (km.rateWhenMentioned < 25) {
      fixes.push({
        id: `key-message-${km.message}`,
        priority: km.rateWhenMentioned < 10 ? "High" : "Medium",
        owner: "Content",
        title: `Key message "${km.message}" rarely appears`,
        why: `Only ${km.rateWhenMentioned}% of answers that mention ${client.brand.name} reflect this message.`,
        action: "Use the exact phrase consistently on the website About page, press releases and executive bios, so AI picks it up.",
        score: 0,
      });
    }
  }

  // 4. Weakest assistant.
  const weakest = [...summary.byAssistant].sort((a, b) => a.clientShareOfModel - b.clientShareOfModel)[0];
  if (weakest && me.shareOfModel - weakest.clientShareOfModel >= 10) {
    fixes.push({
      id: "weak-assistant",
      priority: "Medium",
      owner: "Web team",
      title: `${client.brand.name} is weakest on ${ASSISTANTS[weakest.assistant].label}`,
      why: `Share of model there is ${weakest.clientShareOfModel}%, against ${me.shareOfModel}% across all assistants.`,
      action:
        weakest.assistant === "ai_overviews" || weakest.assistant === "gemini"
          ? "Gemini and AI Overviews lean on Google Search. Strengthen Google rankings for these questions and make sure Google-Extended is not blocked."
          : weakest.assistant === "deepseek"
            ? "DeepSeek answers from what it learned in training. Long-term coverage on well-known sites (Wikipedia, major news) is the main lever."
            : "Check the website allows this assistant's crawler, and look at which sources it cites for competitors.",
      score: 0,
    });
  }

  // 5. Negative tone.
  const negPrompts = summary.byPrompt.filter((p) => p.clientSentiment.negative > p.clientSentiment.positive);
  if (negPrompts.length) {
    fixes.push({
      id: "negative",
      priority: negPrompts.length >= 3 ? "High" : "Medium",
      owner: "PR and media",
      title: `Address negative tone on ${negPrompts.length} question${negPrompts.length > 1 ? "s" : ""}`,
      why: `For example: "${negPrompts[0].text}". Open the question to read the answers and the sources behind them.`,
      action: "Find the source of the negative claim. If it is outdated or wrong, publish a correction or updated facts and ask the outlet to update.",
      score: 0,
    });
  }

  // 6. Inconsistent answers.
  const mixed = summary.byPrompt.filter((p) => p.consistency === "mixed").length;
  if (mixed >= summary.byPrompt.length / 3) {
    fixes.push({
      id: "unstable",
      priority: "Low",
      owner: "Account lead",
      title: `Answers are unstable on ${mixed} of ${summary.byPrompt.length} questions`,
      why: `Repeats of the same question disagreed on whether ${client.brand.name} is mentioned. ${client.brand.name} is on the edge of being included.`,
      action: "These are the quickest wins: a small amount of extra coverage can tip them. Report the range to the client, not one number.",
      score: 0,
    });
  }

  if (leader && !leader.isClient && leader.shareOfModel - me.shareOfModel >= 10) {
    fixes.push({
      id: "leader-gap",
      priority: "Medium",
      owner: "Account lead",
      title: `Study why ${leader.brand} leads`,
      why: `${leader.brand} has ${leader.shareOfModel}% share of model against ${me.shareOfModel}% for ${client.brand.name}.`,
      action: `Open the questions ${leader.brand} wins and look at the sources cited. Use that as the brief for content and PR.`,
      score: 0,
    });
  }

  return fixes;
}

export function fixesFromReadiness(checks: ReadinessCheck[]): Fix[] {
  return checks
    // "unknown" means we could not check, which is not evidence of a problem, so no fix.
    .filter((c) => c.fix && (c.status === "fail" || c.status === "warn"))
    .map((c) => ({
      id: `site-${c.id}`,
      priority: c.impact === "high" && c.status === "fail" ? "High" : c.impact === "low" ? "Low" : "Medium",
      owner: "Web team" as const,
      title: `Website: ${c.label.toLowerCase()}`,
      why: c.detail,
      action: c.fix!,
      score: 0,
    }));
}

export function prioritise(fixes: Fix[]): Fix[] {
  return fixes
    .map((f, i) => ({ ...f, score: PRIORITY_SCORE[f.priority] - i }))
    .sort((a, b) => b.score - a.score);
}

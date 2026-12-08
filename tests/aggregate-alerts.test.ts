import { describe, expect, it } from "vitest";
import { novartis } from "@/lib/clients/seed";
import { summariseRun } from "@/lib/scoring/aggregate";
import { detectAlerts } from "@/lib/scoring/alerts";
import { scoreAnswer } from "@/lib/scoring/score";
import type { Run } from "@/lib/types";

function runOf(texts: string[][], id = "r"): Run {
  // texts[repeat][i] -> one answer per prompt, assistant chatgpt
  const answers = texts.flatMap((list, r) =>
    list.map((text, i) =>
      scoreAnswer({ assistant: "chatgpt", promptId: novartis.prompts[i].id, repeat: r + 1, text, citations: [], model: "t" }, novartis),
    ),
  );
  return { id, clientId: novartis.id, startedAt: "2026-12-01T00:00:00Z", finishedAt: null, status: "done", answers, isSample: false };
}

describe("summariseRun", () => {
  const run = runOf([
    ["Novartis and Pfizer.", "Pfizer only."],
    ["Novartis.", "Roche and Pfizer."],
  ]);
  const s = summariseRun(run, novartis);

  it("share of model adds up to 100", () => {
    const total = s.brands.reduce((a, b) => a + b.shareOfModel, 0);
    expect(Math.round(total)).toBe(100);
  });
  it("mention rate and spread across repeats", () => {
    const n = s.brands.find((b) => b.isClient)!;
    expect(n.mentionRate).toBe(50);
    expect(n.mentionRateSpread).toEqual({ min: 50, max: 50 });
    const p = s.brands.find((b) => b.brand === "Pfizer")!;
    expect(p.mentionRate).toBe(75);
    expect(p.mentionRateSpread).toEqual({ min: 50, max: 100 });
  });
  it("leaves failed answers out of the maths but counts them", () => {
    const r = runOf([["Novartis."]]);
    r.answers.push({ ...r.answers[0], repeat: 2, error: "timeout", text: "" });
    const s2 = summariseRun(r, novartis);
    expect(s2.errors).toBe(1);
    expect(s2.brands.find((b) => b.isClient)!.mentionRate).toBe(100);
  });
});

describe("detectAlerts", () => {
  const before = summariseRun(runOf([["Novartis and Pfizer.", "Novartis.", "Novartis."]]), novartis);
  const after = summariseRun(runOf([["AstraZeneca and Pfizer.", "AstraZeneca.", "Novartis and AstraZeneca."]]), novartis);

  it("is quiet on the first run", () => {
    expect(detectAlerts([before], null)).toEqual([]);
  });
  it("flags a big share drop and a competitor overtaking", () => {
    const kinds = detectAlerts([before, after], null).map((a) => a.kind);
    expect(kinds).toContain("share_shift");
    expect(kinds).toContain("competitor_overtook");
  });
  it("flags accuracy problems from the judge", () => {
    const r = runOf([["Novartis."]]);
    r.answers[0].accuracyFlags = ["Says Novartis is based in Japan."];
    expect(detectAlerts([summariseRun(r, novartis)], r)[0].kind).toBe("accuracy");
  });
});

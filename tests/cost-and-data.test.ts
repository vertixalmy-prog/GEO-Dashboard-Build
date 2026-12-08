import { describe, expect, it } from "vitest";
import { estimateCost } from "@/lib/cost";
import { getDashboard } from "@/lib/data";
import { PILOT_CLIENTS } from "@/lib/clients/seed";
import { backoffMs, classifyStatus } from "@/lib/providers/http";
import { mockAnswer } from "@/lib/providers/mock";
import { novartis } from "@/lib/clients/seed";

describe("estimateCost", () => {
  it("grows with prompts × assistants × repeats × runs", () => {
    const one = estimateCost({ prompts: 30, assistants: ["chatgpt", "perplexity"], repeats: 3, runsPerWeek: 1 });
    const two = estimateCost({ prompts: 30, assistants: ["chatgpt", "perplexity"], repeats: 3, runsPerWeek: 2 });
    expect(one.answersPerRun).toBe(180);
    expect(two.monthlyUsd).toBeCloseTo(one.monthlyUsd * 2, 0);
  });
  it("never goes negative on bad input", () => {
    const e = estimateCost({ prompts: -5, assistants: ["chatgpt"], repeats: 0, runsPerWeek: -1 });
    expect(e.monthlyUsd).toBe(0);
  });
});

describe("pilot acceptance criteria (sample data)", () => {
  for (const c of PILOT_CLIENTS) {
    it(`${c.name}: 30+ prompts, 3+ assistants, 2+ runs, 3+ competitors, fix list`, async () => {
      const d = (await getDashboard(c.slug))!;
      expect(c.prompts.length).toBeGreaterThanOrEqual(30);
      expect(new Set(c.prompts.map((p) => p.id)).size).toBe(c.prompts.length);
      expect(d.latest!.byAssistant.length).toBeGreaterThanOrEqual(3);
      expect(d.history.length).toBeGreaterThanOrEqual(2);
      expect(c.competitors.length).toBeGreaterThanOrEqual(3);
      expect(c.schedule.repeats).toBeGreaterThan(1);
      expect(d.fixes.length).toBeGreaterThan(0);
      expect(d.latest!.sources.length).toBeGreaterThan(0);
    });
  }
});

describe("sample generator", () => {
  it("is deterministic", () => {
    const a = mockAnswer(novartis, novartis.prompts[0], "gemini", 1, { runIndex: 0 });
    const b = mockAnswer(novartis, novartis.prompts[0], "gemini", 1, { runIndex: 0 });
    expect(a).toEqual(b);
  });
});

describe("provider error handling", () => {
  it("explains errors in plain words", () => {
    expect(classifyStatus(401, "OpenAI").kind).toBe("config");
    expect(classifyStatus(429, "OpenAI").kind).toBe("retry");
    expect(classifyStatus(429, "Google Gemini", "Quota exceeded for metric: GenerateRequestsPerDayPerProjectPerModel-FreeTier, limit: 20").kind).toBe("config");
    expect(classifyStatus(429, "Google Gemini", "Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: x").kind).toBe("config");
    expect(classifyStatus(429, "Google Gemini", "Resource exhausted. Please try again later.").kind).toBe("retry");
    expect(classifyStatus(503, "OpenAI").kind).toBe("retry");
    expect(classifyStatus(400, "OpenAI").kind).toBe("fatal");
    expect(classifyStatus(400, "Google Gemini", "API key not valid. Please pass a valid API key.").kind).toBe("config");
    expect(classifyStatus(404, "Google Gemini", "models/x is not found").kind).toBe("config");
    expect(classifyStatus(400, "OpenAI", "bad field").message).toContain("bad field");
  });
  it("backs off and respects Retry-After", () => {
    expect(backoffMs(0)).toBeLessThanOrEqual(1000);
    expect(backoffMs(10)).toBeLessThanOrEqual(30_000);
    expect(backoffMs(0, "7")).toBe(7000);
  });
});

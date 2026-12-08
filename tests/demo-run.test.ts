import { describe, expect, it } from "vitest";
import { DEMO_SECONDS, demoPreview, demoProgress, demoRunId } from "@/lib/demoRun";

describe("demo pulls", () => {
  it("previews a pilot client with all assistants and a cost", () => {
    const p = demoPreview("novartis-malaysia")!;
    expect(p.assistants).toHaveLength(6);
    expect(p.answers).toBe(540);
    expect(p.estimatedCostUsd).toBeGreaterThan(0);
    expect(demoPreview("nope")).toBeNull();
  });
  it("moves from queued to running to done over time", () => {
    const t0 = 1_765_000_000_000;
    const id = demoRunId("gamuda-land", t0);
    expect(demoProgress(id, t0)!.status).toBe("queued");
    const mid = demoProgress(id, t0 + 20_000)!;
    expect(mid.status).toBe("running");
    expect(mid.done).toBeGreaterThan(0);
    expect(mid.done).toBeLessThan(mid.total);
    const end = demoProgress(id, t0 + DEMO_SECONDS * 1000)!;
    expect(end.status).toBe("done");
    expect(end.done).toBe(end.total);
    expect(demoProgress("demo-123-x")).toBeNull();
    expect(demoProgress("not-a-demo")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { gamudaLand, novartis } from "@/lib/clients/seed";
import { matchesKeyMessage, scoreAnswer, sentimentOf } from "@/lib/scoring/score";
import type { RawAnswer } from "@/lib/types";

const raw = (text: string, urls: string[] = []): RawAnswer => ({
  assistant: "chatgpt", promptId: "nv07", repeat: 1, text, citations: urls.map((url) => ({ url })), model: "test",
});

describe("scoreAnswer", () => {
  it("finds brands in the order they are named", () => {
    const s = scoreAnswer(raw("Top firms are Pfizer, then Novartis, and AstraZeneca. Roche is not listed... actually Roche too."), novartis);
    const pos = Object.fromEntries(s.mentions.map((m) => [m.brand, m.position]));
    expect(pos).toEqual({ Novartis: 2, Pfizer: 1, Roche: 4, AstraZeneca: 3 });
  });

  it("matches aliases and ignores partial words", () => {
    const s = scoreAnswer(raw("Astra Zeneca is big. Pfizerish is not a word."), novartis);
    expect(s.mentions.find((m) => m.brand === "AstraZeneca")?.mentioned).toBe(true);
    expect(s.mentions.find((m) => m.brand === "Pfizer")?.mentioned).toBe(false);
  });

  it("counts 'Gamuda Land' once, not as Gamuda plus Land", () => {
    const s = scoreAnswer(raw("Gamuda Land builds townships. SP Setia also does."), gamudaLand);
    expect(s.mentions.find((m) => m.brand === "Gamuda Land")?.position).toBe(1);
    expect(s.mentions.find((m) => m.brand === "S P Setia")?.position).toBe(2);
  });

  it("handles empty and failed answers without crashing", () => {
    const s = scoreAnswer({ ...raw(""), error: "timeout" }, novartis);
    expect(s.mentions.every((m) => !m.mentioned)).toBe(true);
  });

  it("detects the key message only when said about the client", () => {
    const yes = scoreAnswer(raw("Novartis says it is reimagining medicine to improve and extend people's lives."), novartis);
    expect(yes.keyMessageHits).toEqual([0]);
    const no = scoreAnswer(raw("Pfizer is reimagining medicine to improve and extend people's lives. Novartis is big."), novartis);
    expect(no.keyMessageHits).toEqual([]);
  });

  it("extracts cited domains without www and ignores bad URLs", () => {
    const s = scoreAnswer(raw("Novartis.", ["https://www.thestar.com.my/a", "https://thestar.com.my/b", "not a url"]), novartis);
    expect(s.sourceDomains).toEqual(["thestar.com.my"]);
  });
});

describe("sentimentOf", () => {
  it("reads positive, negative and negated text", () => {
    expect(sentimentOf(["Novartis is a trusted, innovative leader."])).toBe("positive");
    expect(sentimentOf(["Novartis faced a lawsuit and complaints."])).toBe("negative");
    expect(sentimentOf(["Novartis is not reliable."])).not.toBe("positive");
    expect(sentimentOf(["Novartis has an office in KL."])).toBe("neutral");
  });
});

describe("matchesKeyMessage", () => {
  it("accepts close wording", () => {
    expect(matchesKeyMessage("Gamuda Land is known as a responsible town maker", "responsible town-maker")).toBe(true);
    expect(matchesKeyMessage("Gamuda Land builds houses", "responsible town-maker")).toBe(false);
  });
});

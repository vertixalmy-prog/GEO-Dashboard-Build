import type { Brand, BrandMention, ClientConfig, RawAnswer, ScoredAnswer, Sentiment } from "../types";

// Rule-based scorer. It is fast, free and predictable, so it runs on every answer.
// In slice 2 an LLM "judge" (Claude Haiku) double-checks sentiment, key messages and
// factual accuracy; this file stays as the fallback when the judge is unavailable.

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Regex that matches a brand name or any alias as whole words, case-insensitive. */
export function brandPattern(brand: Brand): RegExp {
  const names = [brand.name, ...brand.aliases]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length) // longest first, so "Gamuda Land" wins over "Gamuda"
    .map((n) => escapeRe(n).replace(/\s+/g, "\\s+"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

export function firstIndexOf(text: string, brand: Brand): number {
  const re = brandPattern(brand);
  const m = re.exec(text);
  return m ? m.index : -1;
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\n+/g, ". ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const POSITIVE = [
  "leading", "leader", "leaders", "trusted", "reputable", "reliable", "innovative", "innovation",
  "award", "awards", "award-winning", "strong", "excellent", "best", "top", "quality", "well-regarded",
  "well-known", "respected", "pioneer", "pioneering", "recommended", "popular", "sustainable",
  "commitment", "committed", "successful", "renowned", "good", "great", "highly", "praised",
  "outstanding", "robust", "premium", "thoughtful", "well-planned", "positive",
];
const NEGATIVE = [
  "controversy", "controversies", "lawsuit", "lawsuits", "fine", "fined", "scandal", "bribery",
  "complaint", "complaints", "delay", "delays", "delayed", "defect", "defects", "poor", "criticised",
  "criticized", "problem", "problems", "issue", "issues", "recall", "recalls", "worse", "weak",
  "concern", "concerns", "negative", "abandoned", "overpriced", "investigation", "settlement",
];
const POS_SET = new Set(POSITIVE);
const NEG_SET = new Set(NEGATIVE);

export function sentimentOf(sentences: string[]): Sentiment {
  let score = 0;
  for (const s of sentences) {
    const words = s.toLowerCase().match(/[\p{L}-]+/gu) ?? [];
    for (let i = 0; i < words.length; i++) {
      const negated = i > 0 && /^(not|no|never|without|isn't|aren't)$/.test(words[i - 1]);
      if (POS_SET.has(words[i])) score += negated ? -1 : 1;
      else if (NEG_SET.has(words[i])) score += negated ? 0 : -1.5;
    }
  }
  if (score >= 1) return "positive";
  if (score <= -1) return "negative";
  return "neutral";
}

const STOP = new Set(["to", "and", "the", "a", "an", "of", "in", "for", "on", "with", "people's", "people"]);
export function stem(w: string): string {
  let x = w.toLowerCase().replace(/[’']s$/, "");
  for (const suf of ["ings", "ing", "ers", "er", "ed", "es", "s", "e"]) {
    if (x.length > 4 && x.endsWith(suf)) {
      x = x.slice(0, -suf.length);
      break;
    }
  }
  return x;
}
export function contentWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}']+/gu) ?? []).filter((w) => !STOP.has(w)).map(stem);
}

/** True if the text carries the key message: exact phrase, or most of its words. */
export function matchesKeyMessage(text: string, message: string, threshold = 0.6): boolean {
  if (text.toLowerCase().includes(message.toLowerCase())) return true;
  const want = new Set(contentWords(message));
  if (want.size === 0) return false;
  const have = new Set(contentWords(text));
  let hit = 0;
  for (const w of want) if (have.has(w)) hit++;
  return hit / want.size >= threshold;
}

export function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function scoreAnswer(raw: RawAnswer, client: ClientConfig): ScoredAnswer {
  const text = raw.text ?? "";
  const brands = [client.brand, ...client.competitors];
  const sentences = splitSentences(text);

  const found = brands
    .map((b) => ({ b, idx: text ? firstIndexOf(text, b) : -1 }))
    .filter((x) => x.idx >= 0)
    .sort((a, b) => a.idx - b.idx);
  const positionOf = new Map(found.map((x, i) => [x.b.name, i + 1]));

  const mentions: BrandMention[] = brands.map((b) => {
    const pos = positionOf.get(b.name) ?? null;
    if (pos === null) return { brand: b.name, mentioned: false, position: null, sentiment: null };
    const re = brandPattern(b);
    const own = sentences.filter((s) => {
      re.lastIndex = 0;
      return re.test(s);
    });
    return { brand: b.name, mentioned: true, position: pos, sentiment: sentimentOf(own) };
  });

  // Key messages count only when said about the client brand.
  const brandRe = brandPattern(client.brand);
  const brandContext = sentences
    .filter((s, i) => {
      brandRe.lastIndex = 0;
      // include the sentence after a brand mention too ("It is known as ...")
      return brandRe.test(s) || (i > 0 && (brandRe.lastIndex = 0, brandRe.test(sentences[i - 1])));
    })
    .join(" ");
  const keyMessageHits = client.keyMessages
    .map((m, i) => (brandContext && matchesKeyMessage(brandContext, m) ? i : -1))
    .filter((i) => i >= 0);

  const sourceDomains = Array.from(
    new Set(raw.citations.map((c) => hostnameOf(c.url)).filter((h): h is string => !!h)),
  );

  return { ...raw, mentions, keyMessageHits, sourceDomains, accuracyFlags: [] };
}

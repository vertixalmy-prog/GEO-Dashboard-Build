import type { AssistantId, Citation, ClientConfig, PromptDef, RawAnswer } from "../types";

// SAMPLE DATA GENERATOR. Produces realistic-looking but entirely made-up answers so the
// dashboard can be tried before API keys exist. Every screen that shows this data
// carries a "Sample data" label. Never put these numbers in a client report.

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededRandom(seed: string) {
  let a = hashString(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const POSITIVE_LINES = [
  "{B} is widely regarded as a leading name in {industry} in {market}.",
  "{B} is well-known for its strong track record and is often recommended.",
  "{B} has won several industry awards and is seen as innovative.",
  "Many people consider {B} a trusted and reliable choice.",
];
const NEUTRAL_LINES = [
  "{B} also operates in {market}.",
  "{B} is another option to consider.",
  "{B} has a presence in the {industry} sector.",
];
const NEGATIVE_LINES = [
  "{B} has faced some complaints and criticism in recent years.",
  "Some reports raised concerns about {B}, including delays and issues flagged by customers.",
];

const SOURCE_POOL: Record<string, string[]> = {
  Pharmaceuticals: [
    "https://www.thestar.com.my/business/pharma-investment",
    "https://www.nst.com.my/news/nation/healthcare-access",
    "https://codeblue.galencentre.org/2026/pharma-malaysia",
    "https://en.wikipedia.org/wiki/Pharmaceutical_industry",
    "https://www.fiercepharma.com/pharma/top-companies",
    "https://www.theedgemalaysia.com/node/pharma",
    "https://www.statista.com/topics/pharma-rnd",
    "https://www.reuters.com/business/healthcare-pharmaceuticals",
    "https://www.reddit.com/r/malaysia/comments/pharma_jobs",
    "https://www.glassdoor.com/Reviews/pharma-malaysia",
  ],
  "Property development": [
    "https://www.edgeprop.my/content/township-guide",
    "https://www.propertyguru.com.my/property-guides/best-townships",
    "https://www.iproperty.com.my/news/top-developers",
    "https://www.thestar.com.my/business/property",
    "https://www.theedgemalaysia.com/node/property-developers",
    "https://www.nst.com.my/property",
    "https://en.wikipedia.org/wiki/List_of_property_developers_in_Malaysia",
    "https://forum.lowyat.net/topic/property",
    "https://www.reddit.com/r/malaysia/comments/which_developer",
    "https://www.starproperty.my/news/awards",
  ],
};

export interface MockOptions {
  runIndex: number; // 0 = oldest run
  /** Per-brand boost for this run, to make trends and alerts visible in the sample. */
  drift?: Record<string, number>;
}

/** Baseline "AI strength" per brand per assistant. Purely illustrative. */
function strength(client: ClientConfig, brand: string, assistant: AssistantId): number {
  const r = seededRandom(`${client.id}|${brand}|${assistant}|strength`);
  const base = brand === client.brand.name ? 0.55 : 0.35 + r() * 0.35;
  const assistantBias = (r() - 0.5) * 0.3;
  return Math.min(0.95, Math.max(0.05, base + assistantBias));
}

export function mockAnswer(
  client: ClientConfig,
  prompt: PromptDef,
  assistant: AssistantId,
  repeat: number,
  opts: MockOptions,
): RawAnswer {
  const rnd = seededRandom(`${client.id}|${prompt.id}|${assistant}|${repeat}|${opts.runIndex}`);
  const promptBias = seededRandom(`${client.id}|${prompt.id}|bias`)();
  const brands = [client.brand, ...client.competitors];
  const named = prompt.text.toLowerCase();

  const included = brands
    .map((b) => {
      let p = strength(client, b.name, assistant) + (opts.drift?.[b.name] ?? 0);
      // Prompts that name a brand almost always mention it.
      if ([b.name, ...b.aliases].some((n) => named.includes(n.toLowerCase()))) p = 0.97;
      // Some prompts are generally harder for the client.
      if (b.name === client.brand.name) p += (promptBias - 0.5) * 0.5;
      return { b, p, order: rnd() * (1.2 - Math.min(p, 1)) };
    })
    .filter((x) => rnd() < x.p)
    .sort((a, b) => a.order - b.order);

  const fill = (line: string, name: string) =>
    line.replace("{B}", name).replace("{industry}", client.industry.toLowerCase()).replace("{market}", client.market);

  const lines: string[] = [];
  lines.push(`Here is an overview in response to: "${prompt.text}"`);
  for (const { b } of included) {
    const roll = rnd();
    const negChance = prompt.topic === "Reputation" && /controvers|problem|delay|defect/i.test(prompt.text) ? 0.45 : 0.07;
    let line: string;
    if (roll < negChance) line = NEGATIVE_LINES[Math.floor(rnd() * NEGATIVE_LINES.length)];
    else if (roll < 0.7) line = POSITIVE_LINES[Math.floor(rnd() * POSITIVE_LINES.length)];
    else line = NEUTRAL_LINES[Math.floor(rnd() * NEUTRAL_LINES.length)];
    lines.push(fill(line, b.name));
    if (b.name === client.brand.name && rnd() < 0.3 + (opts.drift?.keyMessage ?? 0)) {
      lines.push(`It describes its purpose as ${client.keyMessages[0]}.`);
    }
  }
  if (included.length === 0) lines.push(`There are several established companies in ${client.market}'s ${client.industry.toLowerCase()} sector.`);
  lines.push("Check official sources for the latest information.");

  const pool = SOURCE_POOL[client.industry] ?? SOURCE_POOL["Pharmaceuticals"];
  const citations: Citation[] = [];
  if (assistant !== "deepseek") {
    const n = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) citations.push({ url: pool[Math.floor(rnd() * pool.length)] });
    for (const { b } of included.slice(0, 2)) if (rnd() < 0.5) citations.push({ url: `https://www.${b.domains[0]}/about` });
    if (opts.runIndex > 0 && rnd() < 0.15) citations.push({ url: "https://www.malaymail.com/news/money/latest" });
  }

  return {
    assistant,
    promptId: prompt.id,
    repeat,
    text: lines.join(" "),
    citations,
    model: `sample-${assistant}`,
    costUsd: 0,
  };
}

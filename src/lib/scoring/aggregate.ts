import { ASSISTANT_ORDER } from "../assistants";
import type { AssistantId, ClientConfig, Run, ScoredAnswer, Sentiment } from "../types";

export interface Range {
  min: number;
  max: number;
}

export interface BrandStats {
  brand: string;
  isClient: boolean;
  /** % of answers that mention the brand (0-100). */
  mentionRate: number;
  /** Brand's share of all tracked-brand mentions (0-100). Adds up to 100 across brands. */
  shareOfModel: number;
  /** Lowest and highest mention rate across the repeat passes. Shows how much answers wobble. */
  mentionRateSpread: Range;
  shareOfModelSpread: Range;
  /** Average position when mentioned (1 = named first). null if never mentioned. */
  avgPosition: number | null;
  /** % of answers where the brand is among the first three brands named. */
  top3Rate: number;
  sentiment: Record<Sentiment, number>;
}

export interface AssistantStats {
  assistant: AssistantId;
  answers: number;
  errors: number;
  /** mention rate per brand, keyed by brand name */
  mentionRate: Record<string, number>;
  clientShareOfModel: number;
  clientAvgPosition: number | null;
}

export interface PromptStats {
  promptId: string;
  text: string;
  topic: string;
  answers: number;
  /** % of answers (all assistants and repeats) that mention the client. */
  clientMentionRate: number;
  clientAvgPosition: number | null;
  /** Assistants that mentioned the client at least once. */
  assistantsMentioning: AssistantId[];
  /** Best-performing competitor on this prompt, if it beats the client. */
  leader: { brand: string; mentionRate: number } | null;
  /** "steady" if every repeat agreed; "mixed" if repeats disagreed on mentioning the client. */
  consistency: "steady" | "mixed";
  clientSentiment: Record<Sentiment, number>;
}

export interface SourceStats {
  domain: string;
  /** Number of answers that cite this domain. */
  citations: number;
  /** % of answers that cite it. */
  citationRate: number;
  kind: "client site" | "competitor site" | "news and media" | "reference" | "forum and social" | "property portal" | "other";
  /** Cited in answers that mention the client. */
  withClient: number;
  /** Cited in answers that mention a competitor but not the client. */
  withCompetitorOnly: number;
}

export interface KeyMessageStats {
  message: string;
  /** % of answers that mention the client and also carry this message. */
  rateWhenMentioned: number;
}

export interface RunSummary {
  runId: string;
  startedAt: string;
  answers: number;
  errors: number;
  brands: BrandStats[];
  byAssistant: AssistantStats[];
  byPrompt: PromptStats[];
  sources: SourceStats[];
  keyMessages: KeyMessageStats[];
  /** Answers that mention the client, and answers that mention only competitors. */
  answersWithClient: number;
  answersCompetitorOnly: number;
  isSample: boolean;
}

const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((n / d) * 1000) / 10);
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

function emptySentiment(): Record<Sentiment, number> {
  return { positive: 0, neutral: 0, negative: 0 };
}

function brandNames(client: ClientConfig) {
  return [client.brand.name, ...client.competitors.map((c) => c.name)];
}

function mentionOf(a: ScoredAnswer, brand: string) {
  return a.mentions.find((m) => m.brand === brand);
}

function shareOfModel(answers: ScoredAnswer[], brands: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  let total = 0;
  for (const b of brands) counts[b] = 0;
  for (const a of answers)
    for (const m of a.mentions)
      if (m.mentioned && m.brand in counts) {
        counts[m.brand]++;
        total++;
      }
  const out: Record<string, number> = {};
  for (const b of brands) out[b] = pct(counts[b], total);
  return out;
}

const NEWS = [
  "thestar.com.my", "nst.com.my", "theedgemalaysia.com", "malaymail.com", "freemalaysiatoday.com",
  "bernama.com", "thesun.my", "reuters.com", "bloomberg.com", "fiercepharma.com", "codeblue.galencentre.org",
  "businesstoday.com.my", "theedgemarkets.com", "focusmalaysia.my", "cnbc.com", "ft.com",
];
const REFERENCE = ["wikipedia.org", "britannica.com", "statista.com", "investopedia.com", "who.int", "moh.gov.my", "bursamalaysia.com"];
const FORUMS = ["reddit.com", "lowyat.net", "quora.com", "youtube.com", "facebook.com", "linkedin.com", "glassdoor.com", "x.com", "tiktok.com"];
const PROPERTY = ["propertyguru.com.my", "iproperty.com.my", "edgeprop.my", "mudah.my", "starproperty.my", "newpropertylaunches.com.my"];

const endsWithAny = (host: string, list: string[]) => list.some((d) => host === d || host.endsWith("." + d));

export function classifySource(domain: string, client: ClientConfig): SourceStats["kind"] {
  if (endsWithAny(domain, client.brand.domains)) return "client site";
  if (client.competitors.some((c) => endsWithAny(domain, c.domains))) return "competitor site";
  if (endsWithAny(domain, NEWS)) return "news and media";
  if (endsWithAny(domain, PROPERTY)) return "property portal";
  if (endsWithAny(domain, REFERENCE)) return "reference";
  if (endsWithAny(domain, FORUMS)) return "forum and social";
  return "other";
}

export function summariseRun(run: Run, client: ClientConfig): RunSummary {
  const all = run.answers;
  const ok = all.filter((a) => !a.error);
  const brands = brandNames(client);
  const repeats = Array.from(new Set(ok.map((a) => a.repeat))).sort((a, b) => a - b);

  const overallShare = shareOfModel(ok, brands);
  const shareByRepeat = repeats.map((r) => shareOfModel(ok.filter((a) => a.repeat === r), brands));

  const brandStats: BrandStats[] = brands.map((b) => {
    const ms = ok.map((a) => mentionOf(a, b));
    const mentioned = ms.filter((m) => m?.mentioned);
    const ratesByRepeat = repeats.map((r) => {
      const sub = ok.filter((a) => a.repeat === r);
      return pct(sub.filter((a) => mentionOf(a, b)?.mentioned).length, sub.length);
    });
    const sharesByRepeat = shareByRepeat.map((s) => s[b]);
    const sentiment = emptySentiment();
    for (const m of mentioned) if (m?.sentiment) sentiment[m.sentiment]++;
    return {
      brand: b,
      isClient: b === client.brand.name,
      mentionRate: pct(mentioned.length, ok.length),
      shareOfModel: overallShare[b],
      mentionRateSpread: { min: Math.min(...ratesByRepeat, 100), max: Math.max(...ratesByRepeat, 0) },
      shareOfModelSpread: { min: Math.min(...sharesByRepeat, 100), max: Math.max(...sharesByRepeat, 0) },
      avgPosition: avg(mentioned.map((m) => m!.position!).filter((p) => p != null)),
      top3Rate: pct(mentioned.filter((m) => (m!.position ?? 99) <= 3).length, ok.length),
      sentiment,
    };
  });

  const assistantsInRun = ASSISTANT_ORDER.filter((id) => all.some((a) => a.assistant === id));
  const byAssistant: AssistantStats[] = assistantsInRun.map((id) => {
    const sub = all.filter((a) => a.assistant === id);
    const subOk = sub.filter((a) => !a.error);
    const mentionRate: Record<string, number> = {};
    for (const b of brands) mentionRate[b] = pct(subOk.filter((a) => mentionOf(a, b)?.mentioned).length, subOk.length);
    return {
      assistant: id,
      answers: subOk.length,
      errors: sub.length - subOk.length,
      mentionRate,
      clientShareOfModel: shareOfModel(subOk, brands)[client.brand.name],
      clientAvgPosition: avg(
        subOk.map((a) => mentionOf(a, client.brand.name)?.position).filter((p): p is number => p != null),
      ),
    };
  });

  const byPrompt: PromptStats[] = client.prompts.map((p) => {
    const sub = ok.filter((a) => a.promptId === p.id);
    const clientMs = sub.map((a) => mentionOf(a, client.brand.name));
    const clientRate = pct(clientMs.filter((m) => m?.mentioned).length, sub.length);
    let leader: PromptStats["leader"] = null;
    for (const c of client.competitors) {
      const r = pct(sub.filter((a) => mentionOf(a, c.name)?.mentioned).length, sub.length);
      if (r > clientRate && (!leader || r > leader.mentionRate)) leader = { brand: c.name, mentionRate: r };
    }
    // consistency: for each assistant, did all repeats agree on mentioning the client?
    let mixed = false;
    for (const id of assistantsInRun) {
      const vals = sub.filter((a) => a.assistant === id).map((a) => !!mentionOf(a, client.brand.name)?.mentioned);
      if (vals.length > 1 && new Set(vals).size > 1) mixed = true;
    }
    const clientSentiment = emptySentiment();
    for (const m of clientMs) if (m?.mentioned && m.sentiment) clientSentiment[m.sentiment]++;
    return {
      promptId: p.id,
      text: p.text,
      topic: p.topic,
      answers: sub.length,
      clientMentionRate: clientRate,
      clientAvgPosition: avg(clientMs.map((m) => m?.position).filter((x): x is number => x != null)),
      assistantsMentioning: assistantsInRun.filter((id) =>
        sub.some((a) => a.assistant === id && mentionOf(a, client.brand.name)?.mentioned),
      ),
      leader,
      consistency: mixed ? "mixed" : "steady",
      clientSentiment,
    };
  });

  const srcMap = new Map<string, SourceStats>();
  for (const a of ok) {
    const clientIn = !!mentionOf(a, client.brand.name)?.mentioned;
    const compIn = client.competitors.some((c) => mentionOf(a, c.name)?.mentioned);
    for (const d of a.sourceDomains) {
      const s =
        srcMap.get(d) ??
        { domain: d, citations: 0, citationRate: 0, kind: classifySource(d, client), withClient: 0, withCompetitorOnly: 0 };
      s.citations++;
      if (clientIn) s.withClient++;
      else if (compIn) s.withCompetitorOnly++;
      srcMap.set(d, s);
    }
  }
  const sources = Array.from(srcMap.values())
    .map((s) => ({ ...s, citationRate: pct(s.citations, ok.length) }))
    .sort((a, b) => b.citations - a.citations || a.domain.localeCompare(b.domain));

  const clientMentioned = ok.filter((a) => mentionOf(a, client.brand.name)?.mentioned);
  const keyMessages = client.keyMessages.map((m, i) => ({
    message: m,
    rateWhenMentioned: pct(clientMentioned.filter((a) => a.keyMessageHits.includes(i)).length, clientMentioned.length),
  }));

  return {
    runId: run.id,
    startedAt: run.startedAt,
    answers: ok.length,
    errors: all.length - ok.length,
    brands: brandStats,
    byAssistant,
    byPrompt,
    sources,
    keyMessages,
    answersWithClient: clientMentioned.length,
    answersCompetitorOnly: ok.filter(
      (a) => !mentionOf(a, client.brand.name)?.mentioned && client.competitors.some((c) => mentionOf(a, c.name)?.mentioned),
    ).length,
    isSample: run.isSample,
  };
}

// Core domain types shared by the scoring engine, data layer and UI.

export type AssistantId =
  | "chatgpt"
  | "gemini"
  | "perplexity"
  | "claude"
  | "deepseek"
  | "ai_overviews";

export type Sentiment = "positive" | "neutral" | "negative";

export interface Brand {
  name: string;
  /** Other spellings people (and AI) use, e.g. "Gamuda" for "Gamuda Land". */
  aliases: string[];
  /** Web domains that belong to this brand, used to spot "own site" citations. */
  domains: string[];
}

export interface PromptDef {
  id: string;
  text: string;
  /** Plain-language group shown in the UI, e.g. "Reputation" or "Buying advice". */
  topic: string;
}

export interface ClientConfig {
  id: string;
  slug: string;
  name: string;
  industry: string;
  market: string; // e.g. "Malaysia"
  website: string;
  brand: Brand;
  competitors: Brand[];
  keyMessages: string[];
  prompts: PromptDef[];
  schedule: RunSchedule;
}

export interface RunSchedule {
  /** How many scheduled runs per week (on-demand runs are counted separately). */
  runsPerWeek: number;
  /** How many times each prompt is asked per assistant per run. */
  repeats: number;
  assistants: AssistantId[];
}

/** One citation (link) an assistant gave as a source. */
export interface Citation {
  url: string;
  title?: string;
}

/** What an assistant returned for one prompt, one repeat. */
export interface RawAnswer {
  assistant: AssistantId;
  promptId: string;
  repeat: number; // 1..N
  text: string;
  citations: Citation[];
  model: string;
  /** Approximate cost of this call in USD, if the provider reported usage. */
  costUsd?: number;
  error?: string;
}

/** How one tracked brand (client or competitor) shows up in one answer. */
export interface BrandMention {
  brand: string;
  mentioned: boolean;
  /** 1 = first tracked brand named in the answer. null if not mentioned. */
  position: number | null;
  sentiment: Sentiment | null;
}

export interface ScoredAnswer extends RawAnswer {
  mentions: BrandMention[];
  /** Key messages (by index) that the answer reflects for the client brand. */
  keyMessageHits: number[];
  /** Hostnames of cited sources, e.g. "www.thestar.com.my". */
  sourceDomains: string[];
  /** Short factual-risk notes, e.g. a wrong claim the judge spotted. */
  accuracyFlags: string[];
}

export interface Run {
  id: string;
  clientId: string;
  startedAt: string; // ISO
  finishedAt: string | null;
  status: "queued" | "running" | "done" | "partial" | "failed";
  answers: ScoredAnswer[];
  /** True when this run was generated from sample data, not real AI answers. */
  isSample: boolean;
}

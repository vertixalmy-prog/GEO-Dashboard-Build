import type { AssistantId } from "./types";

export interface AssistantInfo {
  id: AssistantId;
  label: string;
  /** Who we pay and how we collect answers. Shown in the app so nobody has to guess. */
  vendor: string;
  method: string;
  /** Environment variable that turns this assistant on. */
  envKey: string;
  /** Estimated USD per answer (one prompt, one repeat), incl. search fees and tokens. */
  estCostPerAnswerUsd: number;
  /** Max parallel calls we allow to this vendor, to stay inside rate limits. */
  maxConcurrency: number;
}

// Prices checked 8 Dec 2026 on each vendor's pricing page. They change: review quarterly.
// See docs/PLAN.md "Running costs" for the workings.
export const ASSISTANTS: Record<AssistantId, AssistantInfo> = {
  chatgpt: {
    id: "chatgpt",
    label: "ChatGPT",
    vendor: "OpenAI API",
    method: "Official API with web search turned on (similar to ChatGPT with search).",
    envKey: "OPENAI_API_KEY",
    estCostPerAnswerUsd: 0.012,
    maxConcurrency: 8,
  },
  gemini: {
    id: "gemini",
    label: "Gemini",
    vendor: "Google Gemini API",
    method: "Official API with Grounding with Google Search turned on.",
    envKey: "GEMINI_API_KEY",
    estCostPerAnswerUsd: 0.03,
    // Kept low so the free tier's per-minute limit isn't hit all at once.
    maxConcurrency: 4,
  },
  perplexity: {
    id: "perplexity",
    label: "Perplexity",
    vendor: "Perplexity Sonar API",
    method: "Official Sonar API, which searches the web for every answer.",
    envKey: "PERPLEXITY_API_KEY",
    estCostPerAnswerUsd: 0.008,
    maxConcurrency: 5,
  },
  claude: {
    id: "claude",
    label: "Claude",
    vendor: "Anthropic API",
    method: "Official API with the web search tool turned on.",
    envKey: "ANTHROPIC_API_KEY",
    // Claude Sonnet 5.5 by default, the model most free claude.ai users get (~US$0.045 per answer).
    estCostPerAnswerUsd: 0.045,
    maxConcurrency: 5,
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    vendor: "DeepSeek API",
    method: "Official API. Answers come from the model's own knowledge.",
    envKey: "DEEPSEEK_API_KEY",
    estCostPerAnswerUsd: 0.004,
    maxConcurrency: 5,
  },
  ai_overviews: {
    id: "ai_overviews",
    label: "Google AI Overviews",
    vendor: "SerpApi (licensed search results API)",
    method:
      "Google has no API for AI Overviews. We use SerpApi, a paid service that returns Google results, including the AI Overview, from Malaysia.",
    envKey: "SERPAPI_API_KEY",
    estCostPerAnswerUsd: 0.015,
    maxConcurrency: 3,
  },
};

export const ASSISTANT_ORDER: AssistantId[] = [
  "chatgpt",
  "gemini",
  "perplexity",
  "claude",
  "deepseek",
  "ai_overviews",
];

/** Cost of the "judge" model call that scores each answer (sentiment, accuracy, key messages). */
export const SCORING_COST_PER_ANSWER_USD = 0.001;

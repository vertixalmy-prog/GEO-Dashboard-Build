import Anthropic from "@anthropic-ai/sdk";
import { ASSISTANTS } from "../assistants";
import type { AssistantId, Citation } from "../types";
import { postJson, ProviderError, systemPrompt } from "./http";

// Adapters for each AI assistant. All use official APIs only (no bots driving chat apps).
// Status: written against each vendor's published API, NOT yet tested with live keys.
// Slice 2 runs each one against a real key before any client data depends on it.

export interface AskInput {
  prompt: string;
  market: string; // e.g. "Malaysia"
  countryCode: string; // e.g. "MY"
}
export interface AskOutput {
  text: string;
  citations: Citation[];
  model: string;
}
export type Provider = (input: AskInput) => Promise<AskOutput>;

const env = (k: string) => process.env[k]?.trim() || undefined;

function requireKey(id: AssistantId): string {
  const k = env(ASSISTANTS[id].envKey);
  if (!k) throw new ProviderError(`${ASSISTANTS[id].label} is not set up yet. An admin needs to add ${ASSISTANTS[id].envKey}.`, "config");
  return k;
}

export function isConfigured(id: AssistantId): boolean {
  return !!env(ASSISTANTS[id].envKey);
}

// ---------- ChatGPT (OpenAI Responses API + web search) ----------
interface OpenAIResponse {
  model: string;
  output: { type: string; content?: { type: string; text?: string; annotations?: { type: string; url?: string; title?: string }[] }[] }[];
}
const chatgpt: Provider = async ({ prompt, market, countryCode }) => {
  const key = requireKey("chatgpt");
  const model = env("OPENAI_MODEL") ?? "gpt-6.1-terra";
  const r = await postJson<OpenAIResponse>(
    "OpenAI",
    "https://api.openai.com/v1/responses",
    {
      model,
      instructions: systemPrompt(market),
      input: prompt,
      tools: [{ type: "web_search", user_location: { type: "approximate", country: countryCode } }],
    },
    { authorization: `Bearer ${key}` },
  );
  const parts = r.output.filter((o) => o.type === "message").flatMap((o) => o.content ?? []);
  const text = parts.filter((p) => p.type === "output_text").map((p) => p.text ?? "").join("\n");
  const citations = parts
    .flatMap((p) => p.annotations ?? [])
    .filter((a) => a.type === "url_citation" && a.url)
    .map((a) => ({ url: a.url!, title: a.title }));
  return { text, citations, model: r.model ?? model };
};

// ---------- Gemini (Gemini API + Grounding with Google Search) ----------
interface GeminiResponse {
  modelVersion?: string;
  candidates?: {
    content?: { parts?: { text?: string }[] };
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] };
  }[];
}
const gemini: Provider = async ({ prompt, market }) => {
  const key = requireKey("gemini");
  const model = env("GEMINI_MODEL") ?? "gemini-3.8-flash";
  const r = await postJson<GeminiResponse>(
    "Google Gemini",
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      systemInstruction: { parts: [{ text: systemPrompt(market) }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
    },
    { "x-goog-api-key": key },
  );
  const c = r.candidates?.[0];
  const text = (c?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  // Gemini returns redirect links; the title holds the real site's domain.
  const citations = (c?.groundingMetadata?.groundingChunks ?? [])
    .map((g) => g.web)
    .filter((w): w is { uri?: string; title?: string } => !!w)
    .map((w) => ({
      url: w.title && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(w.title) ? `https://${w.title}/` : (w.uri ?? ""),
      title: w.title,
    }))
    .filter((x) => x.url);
  return { text, citations, model: r.modelVersion ?? model };
};

// ---------- Perplexity (Sonar API) ----------
interface PerplexityResponse {
  model: string;
  choices: { message: { content: string } }[];
  citations?: string[];
  search_results?: { url: string; title?: string }[];
}
const perplexity: Provider = async ({ prompt, market, countryCode }) => {
  const key = requireKey("perplexity");
  const model = env("PERPLEXITY_MODEL") ?? "sonar";
  const r = await postJson<PerplexityResponse>(
    "Perplexity",
    "https://api.perplexity.ai/chat/completions",
    {
      model,
      messages: [
        { role: "system", content: systemPrompt(market) },
        { role: "user", content: prompt },
      ],
      web_search_options: { user_location: { country: countryCode } },
    },
    { authorization: `Bearer ${key}` },
  );
  const citations = r.search_results?.length
    ? r.search_results.map((s) => ({ url: s.url, title: s.title }))
    : (r.citations ?? []).map((url) => ({ url }));
  return { text: r.choices?.[0]?.message?.content ?? "", citations, model: r.model ?? model };
};

// ---------- Claude (Anthropic SDK + web search tool) ----------
const claude: Provider = async ({ prompt, market, countryCode }) => {
  const apiKey = requireKey("claude");
  // Sonnet is what most free claude.ai users get, so it best matches what the public sees.
  const model = env("CLAUDE_MODEL") ?? "claude-sonnet-5-5";
  const client = new Anthropic({ apiKey, maxRetries: 3, timeout: 120_000 });
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  let text = "";
  const citations: Citation[] = [];
  try {
    // Web search can pause a long turn; resume it up to 3 times.
    for (let i = 0; i < 3; i++) {
      const res = await client.messages.create({
        model,
        max_tokens: 4000,
        system: systemPrompt(market),
        output_config: { effort: "medium" },
        tools: [
          { type: "web_search_20260318", name: "web_search", max_uses: 3, user_location: { type: "approximate", country: countryCode } },
        ],
        messages,
      });
      if (res.stop_reason === "refusal") throw new ProviderError("Claude declined to answer this question.", "fatal");
      for (const block of res.content) {
        if (block.type === "text") {
          text += block.text;
          for (const c of block.citations ?? []) if (c.type === "web_search_result_location") citations.push({ url: c.url, title: c.title ?? undefined });
        }
      }
      if (res.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: res.content });
    }
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new ProviderError("Anthropic rejected our API key. An admin needs to check it.", "config", 401);
    if (e instanceof Anthropic.RateLimitError) throw new ProviderError("Anthropic is busy (rate limit). We will retry automatically.", "retry", 429);
    if (e instanceof Anthropic.APIConnectionError) throw new ProviderError("Could not reach Anthropic.", "retry");
    if (e instanceof Anthropic.APIError) throw new ProviderError(`Anthropic returned an error (${e.status}).`, (e.status ?? 0) >= 500 ? "retry" : "fatal", e.status);
    throw e;
  }
  return { text, citations, model };
};

// ---------- DeepSeek (OpenAI-compatible chat API, no web search) ----------
interface DeepSeekResponse {
  model: string;
  choices: { message: { content: string } }[];
}
const deepseek: Provider = async ({ prompt, market }) => {
  const key = requireKey("deepseek");
  const model = env("DEEPSEEK_MODEL") ?? "deepseek-flash";
  const r = await postJson<DeepSeekResponse>(
    "DeepSeek",
    "https://api.deepseek.com/chat/completions",
    {
      model,
      messages: [
        { role: "system", content: systemPrompt(market) },
        { role: "user", content: prompt },
      ],
    },
    { authorization: `Bearer ${key}` },
  );
  return { text: r.choices?.[0]?.message?.content ?? "", citations: [], model: r.model ?? model };
};

// ---------- Google AI Overviews (via SerpApi, a licensed search results API) ----------
interface SerpAiOverview {
  text_blocks?: { snippet?: string; list?: { snippet?: string; title?: string }[] }[];
  references?: { link: string; title?: string }[];
  page_token?: string;
}
interface SerpResponse {
  ai_overview?: SerpAiOverview;
  error?: string;
}
function aiOverviewText(o: SerpAiOverview): string {
  return (o.text_blocks ?? [])
    .flatMap((b) => [b.snippet ?? "", ...(b.list ?? []).map((l) => [l.title, l.snippet].filter(Boolean).join(": "))])
    .filter(Boolean)
    .join("\n");
}
const aiOverviews: Provider = async ({ prompt, countryCode }) => {
  const key = requireKey("ai_overviews");
  const get = async (params: Record<string, string>) => {
    const url = "https://serpapi.com/search.json?" + new URLSearchParams({ ...params, api_key: key });
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 60_000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new ProviderError(`SerpApi returned an error (${res.status}).`, res.status >= 500 || res.status === 429 ? "retry" : "config", res.status);
      return (await res.json()) as SerpResponse;
    } finally {
      clearTimeout(t);
    }
  };
  const first = await get({ engine: "google", q: prompt, gl: countryCode.toLowerCase(), hl: "en", google_domain: "google.com.my" });
  let overview = first.ai_overview;
  // Some AI Overviews load separately and need a second request with the page token.
  if (overview?.page_token && !overview.text_blocks) {
    overview = (await get({ engine: "google_ai_overview", page_token: overview.page_token })).ai_overview;
  }
  if (!overview) return { text: "", citations: [], model: "google-ai-overview (none shown)" };
  return {
    text: aiOverviewText(overview),
    citations: (overview.references ?? []).map((r) => ({ url: r.link, title: r.title })),
    model: "google-ai-overview",
  };
};

export const PROVIDERS: Record<AssistantId, Provider> = {
  chatgpt,
  gemini,
  perplexity,
  claude,
  deepseek,
  ai_overviews: aiOverviews,
};

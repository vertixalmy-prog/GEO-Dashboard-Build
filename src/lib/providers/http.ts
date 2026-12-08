// Shared HTTP helpers for the assistant adapters: timeouts, retries with backoff,
// and error messages a non-engineer can act on.

export class ProviderError extends Error {
  constructor(
    message: string,
    /** "retry" = temporary (rate limit, outage). "config" = fix settings (bad key). "fatal" = give up. */
    public readonly kind: "retry" | "config" | "fatal",
    public readonly status?: number,
  ) {
    super(message);
  }
}

export function classifyStatus(status: number, vendor: string, detail = ""): ProviderError {
  const d = detail.toLowerCase();
  // Google answers a bad key with 400 "API key not valid", not 401.
  if (status === 401 || status === 403 || d.includes("api key not valid") || d.includes("api_key_invalid"))
    return new ProviderError(`${vendor} rejected our API key. An admin needs to check the key in settings.`, "config", status);
  if (status === 402)
    return new ProviderError(`${vendor} says the account is out of credit. An admin needs to top it up.`, "config", status);
  if (status === 429) {
    // A daily allowance (or one of zero, e.g. a feature the free plan doesn't include) won't recover by retrying in a minute.
    if (/limit: ?0\b|perday|per day|daily/i.test(detail))
      return new ProviderError(
        `${vendor} says this account's allowance is used up or doesn't cover this. An admin needs to check the plan and billing for this key. (${vendor} said: ${detail})`,
        "config",
        status,
      );
    return new ProviderError(`${vendor} is busy (rate limit). We will retry automatically.${detail ? ` (${vendor} said: ${detail})` : ""}`, "retry", status);
  }
  if (status >= 500) return new ProviderError(`${vendor} had a temporary problem. We will retry automatically.`, "retry", status);
  // A missing model is a settings problem: every call would fail the same way.
  if (status === 404)
    return new ProviderError(
      `${vendor} does not recognise the AI model we asked for. An admin needs to update the model name in settings.${detail ? ` (${vendor} said: ${detail})` : ""}`,
      "config",
      status,
    );
  return new ProviderError(
    `${vendor} returned an unexpected error (${status}).${detail ? ` ${vendor} said: ${detail}` : ""}`,
    "fatal",
    status,
  );
}

/** The vendor's own short error message, if any, so admins can see what went wrong. Never includes our key. */
async function errorDetail(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    let msg = raw;
    try {
      const j = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
      msg = (typeof j.error === "string" ? j.error : j.error?.message) ?? j.message ?? raw;
    } catch {}
    return msg.replace(/\s+/g, " ").trim().slice(0, 200);
  } catch {
    return "";
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Exponential backoff with jitter: ~1s, 2s, 4s ... capped at 30s. */
export function backoffMs(attempt: number, retryAfterHeader?: string | null): number {
  const ra = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  if (Number.isFinite(ra) && ra > 0) return Math.min(ra * 1000, 60_000);
  const base = Math.min(30_000, 1000 * 2 ** attempt);
  return base / 2 + Math.random() * (base / 2);
}

export async function postJson<T>(
  vendor: string,
  url: string,
  body: unknown,
  headers: Record<string, string>,
  { timeoutMs = 90_000, retries = 3 }: { timeoutMs?: number; retries?: number } = {},
): Promise<T> {
  let lastErr: ProviderError | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (res.ok) return (await res.json()) as T;
      const err = classifyStatus(res.status, vendor, await errorDetail(res));
      if (err.kind !== "retry" || attempt === retries) throw err;
      lastErr = err;
      await sleep(backoffMs(attempt, res.headers.get("retry-after")));
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      lastErr = new ProviderError(
        (e as Error).name === "AbortError" ? `${vendor} took too long to answer.` : `Could not reach ${vendor}.`,
        "retry",
      );
      if (attempt === retries) throw lastErr;
      await sleep(backoffMs(attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr ?? new ProviderError(`${vendor} failed.`, "fatal");
}

/** System prompt shared by every assistant, so answers are comparable. */
export function systemPrompt(market: string) {
  return `You are a helpful assistant. The user is located in ${market}. Answer the question as you normally would for a member of the public. Name specific companies where relevant.`;
}

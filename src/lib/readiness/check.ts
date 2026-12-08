// Site readiness: can AI assistants find, read and understand the client's website?
// Needs no API keys. Only reads public pages (robots.txt, sitemap, the page itself).

export type CheckStatus = "pass" | "warn" | "fail" | "unknown";

export interface ReadinessCheck {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  /** What to do about it, written for a non-technical reader. */
  fix?: string;
  impact: "high" | "medium" | "low";
}

export interface ReadinessResult {
  url: string;
  checkedAt: string;
  reachable: boolean;
  checks: ReadinessCheck[];
  error?: string;
}

/** AI crawlers that decide whether an assistant can read or cite a site. */
export const AI_CRAWLERS: { agent: string; owner: string }[] = [
  { agent: "GPTBot", owner: "OpenAI (training)" },
  { agent: "OAI-SearchBot", owner: "ChatGPT search" },
  { agent: "ChatGPT-User", owner: "ChatGPT browsing" },
  { agent: "PerplexityBot", owner: "Perplexity" },
  { agent: "ClaudeBot", owner: "Anthropic Claude" },
  { agent: "Claude-SearchBot", owner: "Claude search" },
  { agent: "Google-Extended", owner: "Gemini" },
  { agent: "Googlebot", owner: "Google Search and AI Overviews" },
];

interface RobotsGroup {
  agents: string[];
  rules: { allow: boolean; path: string }[];
}

export function parseRobots(txt: string): { groups: RobotsGroup[]; sitemaps: string[] } {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === "allow" || key === "disallow") {
      lastWasAgent = false;
      if (current) current.rules.push({ allow: key === "allow", path: value });
    } else if (key === "sitemap") {
      sitemaps.push(value);
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

/** Is `path` allowed for `agent`? Follows the longest-match rule used by Google and RFC 9309. */
export function isAllowed(robots: ReturnType<typeof parseRobots>, agent: string, path: string): boolean {
  const a = agent.toLowerCase();
  let group = robots.groups.filter((g) => g.agents.includes(a));
  if (group.length === 0) group = robots.groups.filter((g) => g.agents.includes("*"));
  const rules = group.flatMap((g) => g.rules).filter((r) => r.path !== "" || !r.allow);
  let best: { allow: boolean; len: number } | null = null;
  for (const r of rules) {
    if (r.path === "") continue; // "Disallow:" with nothing means allow everything
    const re = new RegExp(
      "^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"),
    );
    if (re.test(path)) {
      const len = r.path.length;
      if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
    }
  }
  return best ? best.allow : true;
}

export interface HtmlFacts {
  title: string | null;
  metaDescription: string | null;
  canonical: string | null;
  schemaTypes: string[];
  wordCount: number;
  h1Count: number;
  noindex: boolean;
}

export function analyseHtml(html: string): HtmlFacts {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() || null;
  const metaDescription =
    html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1]?.trim() ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i)?.[1]?.trim() ||
    null;
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1] ?? null;
  const noindex = /<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html);

  const schemaTypes = new Set<string>();
  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = ldRe.exec(html))) {
    try {
      collectTypes(JSON.parse(m[1].trim()), schemaTypes);
    } catch {
      schemaTypes.add("(unreadable JSON-LD)");
    }
  }

  const visible = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ");
  const wordCount = (visible.match(/[\p{L}\p{N}]+/gu) ?? []).length;
  const h1Count = (html.match(/<h1[\s>]/gi) ?? []).length;
  return { title, metaDescription, canonical, schemaTypes: Array.from(schemaTypes), wordCount, h1Count, noindex };
}

function collectTypes(node: unknown, out: Set<string>) {
  if (Array.isArray(node)) return node.forEach((n) => collectTypes(n, out));
  if (node && typeof node === "object") {
    const o = node as Record<string, unknown>;
    const t = o["@type"];
    if (typeof t === "string") out.add(t);
    if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && out.add(x));
    if (o["@graph"]) collectTypes(o["@graph"], out);
  }
}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

async function getText(fetcher: Fetcher, url: string, timeoutMs: number) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetcher(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; GEO-Readiness-Check/1.0)" },
    });
    const text = res.ok ? (await res.text()).slice(0, 2_000_000) : "";
    return { status: res.status, ok: res.ok, text };
  } finally {
    clearTimeout(t);
  }
}

/** Build the list of checks from already-fetched facts. Pure, so it is easy to test. */
export function buildChecks(input: {
  url: string;
  robotsTxt: string | null;
  sitemapFound: boolean | null;
  html: string | null;
  /** HTTP status of the page, or null if we could not reach it at all. */
  pageStatus?: number | null;
  llmsTxtFound: boolean | null;
}): ReadinessCheck[] {
  const checks: ReadinessCheck[] = [];
  const path = new URL(input.url).pathname || "/";

  if (input.robotsTxt === null) {
    checks.push({
      id: "robots", label: "AI assistants are allowed to read the site", status: "unknown", impact: "high",
      detail: "We could not read robots.txt, so we cannot tell which AI crawlers are allowed.",
      fix: "Ask the web team to make sure /robots.txt loads.",
    });
  } else {
    const robots = parseRobots(input.robotsTxt);
    const blocked = AI_CRAWLERS.filter((c) => !isAllowed(robots, c.agent, path));
    checks.push({
      id: "robots",
      label: "AI assistants are allowed to read the site",
      status: blocked.length === 0 ? "pass" : blocked.some((b) => b.agent === "Googlebot" || b.agent === "OAI-SearchBot" || b.agent === "PerplexityBot") ? "fail" : "warn",
      impact: "high",
      detail: blocked.length === 0
        ? "None of the main AI crawlers are blocked."
        : `Blocked: ${blocked.map((b) => `${b.agent} (${b.owner})`).join(", ")}.`,
      fix: blocked.length === 0 ? undefined
        : "Ask the web team to allow these crawlers in robots.txt, unless the client blocked them on purpose. Blocked assistants cannot read or cite the site.",
    });
  }

  checks.push(
    input.sitemapFound === null
      ? { id: "sitemap", label: "Sitemap is published", status: "unknown", impact: "medium", detail: "We could not check for a sitemap." }
      : {
          id: "sitemap", label: "Sitemap is published", impact: "medium",
          status: input.sitemapFound ? "pass" : "fail",
          detail: input.sitemapFound ? "A sitemap was found." : "No sitemap found in robots.txt or at /sitemap.xml.",
          fix: input.sitemapFound ? undefined : "Publish a sitemap.xml and list it in robots.txt so crawlers find every page.",
        },
  );

  if (input.html === null) {
    const reached = typeof input.pageStatus === "number";
    checks.push(
      reached
        ? {
            id: "page", label: "Page loads", status: "fail", impact: "high",
            detail: `The page answered with an error (HTTP ${input.pageStatus}).`,
            fix: "Check the address is right and the page is public. AI cannot cite a page that does not load.",
          }
        : {
            id: "page", label: "Page loads", status: "unknown", impact: "high",
            detail: "We could not reach the page. It may block automated checks, or our connection failed.",
          },
    );
    return checks;
  }

  const f = analyseHtml(input.html);
  checks.push({
    id: "noindex", label: "Page is allowed in search", impact: "high",
    status: f.noindex ? "fail" : "pass",
    detail: f.noindex ? "The page tells search engines not to index it (noindex)." : "The page can be indexed.",
    fix: f.noindex ? "Remove the noindex tag so Google and AI search can show this page." : undefined,
  });
  const hasOrg = f.schemaTypes.some((t) => /Organization|Corporation|LocalBusiness|RealEstateAgent/i.test(t));
  checks.push({
    id: "schema", label: "Structured data describes the brand", impact: "high",
    status: hasOrg ? "pass" : f.schemaTypes.length ? "warn" : "fail",
    detail: f.schemaTypes.length ? `Found schema types: ${f.schemaTypes.join(", ")}.` : "No structured data (schema.org JSON-LD) found.",
    fix: hasOrg ? undefined
      : "Add Organization schema (name, logo, official website, social profiles, description using the key message). It helps AI state facts about the brand correctly.",
  });
  checks.push({
    id: "readable", label: "Content can be read without JavaScript", impact: "medium",
    status: f.wordCount >= 250 ? "pass" : f.wordCount >= 80 ? "warn" : "fail",
    detail: `About ${f.wordCount} words of text are in the page as delivered.`,
    fix: f.wordCount >= 250 ? undefined
      : "Many AI crawlers do not run JavaScript. Make sure the main text is in the page's HTML (server-side rendering).",
  });
  checks.push({
    id: "meta", label: "Clear page title and description", impact: "medium",
    status: f.title && f.metaDescription ? "pass" : "warn",
    detail: `Title: ${f.title ? "yes" : "missing"}. Description: ${f.metaDescription ? "yes" : "missing"}.`,
    fix: f.title && f.metaDescription ? undefined : "Write a page title and meta description that name the brand and say what it does.",
  });
  checks.push({
    id: "h1", label: "One main heading", impact: "low",
    status: f.h1Count === 1 ? "pass" : "warn",
    detail: `${f.h1Count} main heading(s) (H1) found.`,
    fix: f.h1Count === 1 ? undefined : "Use exactly one H1 heading that states what the page is about.",
  });
  checks.push({
    id: "canonical", label: "Canonical address set", impact: "low",
    status: f.canonical ? "pass" : "warn",
    detail: f.canonical ? `Canonical: ${f.canonical}` : "No canonical tag.",
    fix: f.canonical ? undefined : "Add a canonical tag so duplicate versions of the page are not split.",
  });
  if (input.llmsTxtFound !== null) {
    checks.push({
      id: "llms", label: "llms.txt guide for AI (optional)", impact: "low",
      status: input.llmsTxtFound ? "pass" : "warn",
      detail: input.llmsTxtFound ? "An llms.txt file was found." : "No llms.txt file. This is a new, optional standard.",
      fix: input.llmsTxtFound ? undefined : "Optional: publish /llms.txt listing the key pages and facts about the brand.",
    });
  }
  return checks;
}

export async function checkSite(url: string, fetcher: Fetcher = fetch, timeoutMs = 10_000): Promise<ReadinessResult> {
  const checkedAt = new Date().toISOString();
  let origin: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("bad protocol");
    origin = u.origin;
  } catch {
    return { url, checkedAt, reachable: false, checks: [], error: "That website address is not valid. It should start with https://" };
  }

  const safe = async <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
  const [robotsRes, pageRes, llmsRes] = await Promise.all([
    safe(getText(fetcher, origin + "/robots.txt", timeoutMs)),
    safe(getText(fetcher, url, timeoutMs)),
    safe(getText(fetcher, origin + "/llms.txt", timeoutMs)),
  ]);

  const robotsTxt = robotsRes ? (robotsRes.ok ? robotsRes.text : "") : null; // 404 = no rules = allowed
  let sitemapFound: boolean | null = null;
  const listed = robotsTxt ? parseRobots(robotsTxt).sitemaps : [];
  if (listed.length > 0) sitemapFound = true;
  else {
    const sm = await safe(getText(fetcher, origin + "/sitemap.xml", timeoutMs));
    sitemapFound = sm ? sm.ok : null;
  }

  const reachable = !!pageRes?.ok;
  if (!pageRes && !robotsRes) {
    return {
      url, checkedAt, reachable: false, checks: [],
      error: "We could not connect to the website at all. It may be down or blocking automated checks. Try again later.",
    };
  }
  return {
    url,
    checkedAt,
    reachable,
    checks: buildChecks({
      url,
      robotsTxt,
      sitemapFound,
      html: reachable ? pageRes!.text : null,
      pageStatus: pageRes ? pageRes.status : null,
      llmsTxtFound: llmsRes ? llmsRes.ok && llmsRes.text.length > 0 : null,
    }),
    error: reachable ? undefined : "We could not load the website. It may be down, or it may block automated checks.",
  };
}

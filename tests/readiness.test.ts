import { describe, expect, it } from "vitest";
import { analyseHtml, buildChecks, checkSite, isAllowed, parseRobots } from "@/lib/readiness/check";
import { fixesFromReadiness } from "@/lib/scoring/fixes";

const ROBOTS = `
User-agent: GPTBot
Disallow: /

User-agent: *
Disallow: /private/
Allow: /private/ok
Sitemap: https://example.com/sitemap.xml
`;

describe("robots.txt", () => {
  const r = parseRobots(ROBOTS);
  it("applies agent-specific groups", () => {
    expect(isAllowed(r, "GPTBot", "/about")).toBe(false);
    expect(isAllowed(r, "PerplexityBot", "/about")).toBe(true);
  });
  it("uses the longest matching rule", () => {
    expect(isAllowed(r, "ClaudeBot", "/private/x")).toBe(false);
    expect(isAllowed(r, "ClaudeBot", "/private/ok")).toBe(true);
  });
  it("finds sitemaps", () => expect(r.sitemaps).toEqual(["https://example.com/sitemap.xml"]));
  it("treats empty Disallow as allow all", () => expect(isAllowed(parseRobots("User-agent: *\nDisallow:"), "GPTBot", "/")).toBe(true));
});

describe("analyseHtml", () => {
  it("finds schema types in @graph and basic tags", () => {
    const html = `<html><head><title>Hi</title><meta name="description" content="About us">
      <script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":["WebPage"]}]}</script></head>
      <body><h1>Title</h1><p>${"word ".repeat(300)}</p></body></html>`;
    const f = analyseHtml(html);
    expect(f.schemaTypes.sort()).toEqual(["Organization", "WebPage"]);
    expect(f.title).toBe("Hi");
    expect(f.metaDescription).toBe("About us");
    expect(f.wordCount).toBeGreaterThan(300);
    expect(f.h1Count).toBe(1);
  });
});

describe("buildChecks and fixes", () => {
  it("turns a blocked crawler and missing schema into high-priority fixes", () => {
    const checks = buildChecks({ url: "https://example.com/about", robotsTxt: "User-agent: OAI-SearchBot\nDisallow: /", sitemapFound: false, html: "<html><body>short</body></html>", llmsTxtFound: false });
    expect(checks.find((c) => c.id === "robots")?.status).toBe("fail");
    const fixes = fixesFromReadiness(checks);
    expect(fixes.some((f) => f.id === "site-robots" && f.priority === "High")).toBe(true);
    expect(fixes.some((f) => f.id === "site-schema")).toBe(true);
  });
  it("does not invent fixes when we could not reach the site", () => {
    const checks = buildChecks({ url: "https://example.com/", robotsTxt: null, sitemapFound: null, html: null, pageStatus: null, llmsTxtFound: null });
    expect(fixesFromReadiness(checks)).toEqual([]);
  });
});

describe("checkSite", () => {
  it("rejects bad addresses with a helpful message", async () => {
    const r = await checkSite("ftp://nope");
    expect(r.error).toMatch(/https/);
  });
  it("reports a friendly error when the network fails", async () => {
    const r = await checkSite("https://example.com/", async () => { throw new Error("down"); });
    expect(r.reachable).toBe(false);
    expect(r.checks).toEqual([]);
    expect(r.error).toMatch(/could not connect/i);
  });
  it("runs all checks against a working site", async () => {
    const pages: Record<string, string> = {
      "https://example.com/robots.txt": "User-agent: *\nAllow: /\nSitemap: https://example.com/s.xml",
      "https://example.com/about": `<title>T</title><meta name="description" content="d"><script type="application/ld+json">{"@type":"Organization"}</script><h1>A</h1>${"<p>word</p>".repeat(300)}`,
    };
    const fake = async (url: string) => new Response(pages[url] ?? "", { status: pages[url] ? 200 : 404 });
    const r = await checkSite("https://example.com/about", fake);
    expect(r.reachable).toBe(true);
    expect(r.checks.filter((c) => c.status === "fail")).toEqual([]);
  });
});

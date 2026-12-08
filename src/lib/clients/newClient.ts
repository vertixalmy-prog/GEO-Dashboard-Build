// Checks and shapes the "Add a client" form. Pure functions, so the browser and the server
// use exactly the same rules, and the tests can cover them.

export const MARKETS: { name: string; code: string }[] = [
  { name: "Malaysia", code: "MY" },
  { name: "Singapore", code: "SG" },
  { name: "Indonesia", code: "ID" },
  { name: "Thailand", code: "TH" },
  { name: "Philippines", code: "PH" },
  { name: "Vietnam", code: "VN" },
];

export const LIMITS = { minCompetitors: 3, maxCompetitors: 6, minQuestions: 5, maxQuestions: 50, maxKeyMessages: 5 };

export interface NewClientForm {
  name: string;
  industry: string;
  website: string;
  market: string;
  aliases: string; // comma separated
  competitors: { name: string; website: string }[];
  keyMessages: string; // one per line
  questions: string; // one per line; a line ending in ":" starts a new topic
}

export interface CleanBrand {
  name: string;
  aliases: string[];
  domains: string[];
}
export interface CleanClient {
  name: string;
  slug: string;
  industry: string;
  market: string;
  countryCode: string;
  website: string;
  brand: CleanBrand;
  competitors: CleanBrand[];
  keyMessages: string[];
  questions: { topic: string; text: string }[];
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

export function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  if (s === "new") return "new-client"; // /clients/new is the "Add a client" page
  return s.length >= 2 ? s : `client-${s || "new"}`;
}

/** Turns "novartis.com", "www.novartis.com/my" or "https://…" into a clean https URL, or null. */
export function normaliseUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) return null;
    u.protocol = "https:";
    return u.toString();
  } catch {
    return null;
  }
}

export function domainOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
}

/** Reads the questions box. A line ending in ":" (and with no "?") names the topic for the lines below it. */
export function parseQuestions(raw: string): { topic: string; text: string }[] {
  let topic = "General";
  const seen = new Set<string>();
  const out: { topic: string; text: string }[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const t = tidy(line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, ""));
    if (!t) continue;
    if (t.endsWith(":") && !t.includes("?") && t.length <= 60) {
      topic = t.slice(0, -1).trim() || "General";
      continue;
    }
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ topic, text: t });
  }
  return out;
}

/** Returns a list of problems in plain words (empty = fine) and the cleaned client. */
export function validateNewClient(f: NewClientForm): { errors: Record<string, string>; client: CleanClient | null } {
  const errors: Record<string, string> = {};
  const name = tidy(f.name ?? "");
  const industry = tidy(f.industry ?? "");
  const market = MARKETS.find((m) => m.name === f.market) ?? null;
  const website = normaliseUrl(f.website ?? "");

  if (name.length < 2 || name.length > 120) errors.name = "Type the client's name (2 to 120 letters).";
  if (industry.length < 2 || industry.length > 60) errors.industry = "Type the industry, for example \"property\" or \"pharmaceutical\".";
  if (!market) errors.market = "Pick a market from the list.";
  if (!website) errors.website = "Type the client's website, for example gamudaland.com.my.";

  const aliases = [...new Set((f.aliases ?? "").split(",").map(tidy).filter((a) => a && a.toLowerCase() !== name.toLowerCase()))].slice(0, 10);

  const comps: CleanBrand[] = [];
  const compNames = new Set<string>();
  (f.competitors ?? []).forEach((c, i) => {
    const cn = tidy(c.name ?? "");
    const cw = (c.website ?? "").trim();
    if (!cn && !cw) return;
    if (cn.length < 2) {
      errors[`competitor${i}`] = "Type the competitor's name, or clear this row.";
      return;
    }
    if (cn.toLowerCase() === name.toLowerCase()) {
      errors[`competitor${i}`] = "This is the client itself. Type a competitor instead.";
      return;
    }
    if (compNames.has(cn.toLowerCase())) {
      errors[`competitor${i}`] = "This competitor is already listed.";
      return;
    }
    const url = cw ? normaliseUrl(cw) : null;
    if (cw && !url) {
      errors[`competitor${i}`] = "That website doesn't look right. Use something like ioiproperties.com.my, or leave it blank.";
      return;
    }
    compNames.add(cn.toLowerCase());
    comps.push({ name: cn, aliases: [], domains: url ? [domainOf(url)] : [] });
  });
  if (comps.length < LIMITS.minCompetitors)
    errors.competitors = `Add at least ${LIMITS.minCompetitors} competitors, so the share of model means something.`;
  if (comps.length > LIMITS.maxCompetitors) errors.competitors = `Use at most ${LIMITS.maxCompetitors} competitors.`;

  const keyMessages = [...new Set((f.keyMessages ?? "").split(/\r?\n/).map(tidy).filter(Boolean))];
  if (keyMessages.length > LIMITS.maxKeyMessages) errors.keyMessages = `Use at most ${LIMITS.maxKeyMessages} key messages.`;
  if (keyMessages.some((k) => k.length > 200)) errors.keyMessages = "Keep each key message under 200 characters.";

  const questions = parseQuestions(f.questions ?? "");
  if (questions.length < LIMITS.minQuestions)
    errors.questions = `Add at least ${LIMITS.minQuestions} questions (one per line). Use "Fill in starter questions" if you want a head start.`;
  else if (questions.length > LIMITS.maxQuestions) errors.questions = `Use at most ${LIMITS.maxQuestions} questions. Each one adds to the cost of every pull.`;
  else if (questions.some((q) => q.text.length < 5 || q.text.length > 500)) errors.questions = "Each question must be 5 to 500 characters long.";

  if (Object.keys(errors).length || !market || !website) return { errors, client: null };
  return {
    errors,
    client: {
      name,
      slug: slugify(name),
      industry,
      market: market.name,
      countryCode: market.code,
      website,
      brand: { name, aliases, domains: [domainOf(website)] },
      competitors: comps,
      keyMessages,
      questions,
    },
  };
}

/** A sensible first set of questions, written from the form. No AI involved, so it costs nothing. */
export function starterQuestions(f: Pick<NewClientForm, "name" | "industry" | "market" | "competitors">): string {
  const b = tidy(f.name) || "the client";
  const ind = tidy(f.industry).toLowerCase() || "industry";
  const m = tidy(f.market) || "Malaysia";
  const comps = (f.competitors ?? []).map((c) => tidy(c.name)).filter(Boolean).slice(0, 3);
  const lines = [
    "Reputation:",
    `What do you know about ${b}?`,
    `Is ${b} a trustworthy ${ind} company in ${m}?`,
    `What is ${b} known for?`,
    `Has ${b} been involved in any controversies?`,
    "",
    "Category leaders:",
    `Which are the top ${ind} companies in ${m}?`,
    `Which ${ind} companies are the most innovative in ${m}?`,
    `Which ${ind} brands do people in ${m} trust most?`,
    `Which ${ind} company would you recommend in ${m}, and why?`,
    "",
    "Choosing a company:",
    `What should I look for when choosing a ${ind} company in ${m}?`,
    `Which ${ind} companies offer the best value in ${m}?`,
    `Which ${ind} companies have the best customer reviews in ${m}?`,
    "",
    "Sustainability and community:",
    `Which ${ind} companies in ${m} have the best sustainability record?`,
    `Which ${ind} companies give back most to the community in ${m}?`,
    "",
    "Employer:",
    `What are the best ${ind} companies to work for in ${m}?`,
    `Is ${b} a good place to work?`,
    "",
    "Comparisons:",
    `What are the alternatives to ${b}?`,
    ...comps.map((c) => `${b} vs ${c}: how do they compare?`),
  ];
  return lines.join("\n");
}

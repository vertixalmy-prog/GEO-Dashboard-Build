# GEO Dashboard: plan

_Last updated 8 Dec 2026 (decisions added)._

## In plain words

**What we are building.** An internal web app for the agency that:

1. Asks AI assistants (ChatGPT, Gemini, Perplexity, Claude, DeepSeek and Google AI Overviews) the questions the public asks about a client's industry, using each vendor's official API.
2. Asks every question 3 times per assistant, because answers change, and reports the range rather than one answer.
3. Scores every answer: is the client named, in what position, in what tone, does it carry the key message, and which websites are cited.
4. Shows a dashboard per client: share of model against competitors, trend over time, tone, top sources, a live website readiness check and a ranked "what to do next" list.
5. Flags big changes, declares running costs per client per month, and exports a client-ready report.

**How we build it.** In small slices you can try after each one.

| Slice | What you get | Needs from you |
|---|---|---|
| **1 (this one)** | The full dashboard working on **sample data** for Novartis Malaysia and Gamuda Land, the scoring engine, alerts, the fix list, the live website check, the cost page and the database design. | Nothing. Try it and tell me what is unclear. |
| 2 | Google login, the database switched on, **real AI answers**, a "Run now" button with a progress bar, and the weekly schedule. Real cost recorded per run. | API keys, the agency email domain, Vercel and Supabase access. |
| 3 | "Add a client" wizard (brand, competitors, key messages, suggested starter questions), team roles, budget cap per client. | Feedback on slice 2. |
| 4 | Client report: PDF export and a share link that needs no login (expires after 30 days, can be revoked). Alert emails. | Your sign-off on the report layout. |
| 5 | AI "judge" double-checks tone and spots factual errors about the client; load test with 100 simulated users; hand-over notes. | |

**Definition of done for the pilot** (from the brief): two real clients, 30+ questions, 3+ assistants, 2+ runs, share of model against 3+ competitors, tone, sources and a fix list, an account lead happy to send the report, and running costs declared per client per month.

### Decisions so far

- **Claude model:** Claude Sonnet 5.5, the model most free claude.ai users get, so results match what the public sees (about US$0.045 per answer). Change with `CLAUDE_MODEL`.
- **Pulls are on demand, billed to the client per pull (decided 8 Dec).** Every pull records who asked, the reason or billing reference, an estimate up front, and the actual cost per assistant when it ends. The Costs page lists every pull with a "Billed / Not billed yet / Not billable" column and a CSV download for finance. A pilot pull (540 answers) costs about **US$10.80 (RM48)**.
- **Run frequency (if a client wants a regular schedule):** weekly scheduled runs plus on-demand runs after big news. About **US$47 (RM206) per client a month**. At 4–5 runs a week it would be about US$211 (RM927). The schedule is a per-client setting, so it can change later without code.
- **Hosting for the pilot:** start on free tiers (Vercel Hobby, Supabase Free). See the risks below for when we must upgrade.
- **Login:** Google sign-in, only for **wearevx.com** and **vertixal.com** addresses. Enforced inside the database (`app_settings.allowed_email_domains`), so it cannot be bypassed from the browser. Named admin emails go in `app_settings.admin_emails`.
- **Database:** dedicated Supabase project `geo-dashboard` (Singapore region), free plan. Tables, access rules and both pilot clients (30 questions each) are loaded.

### Still open

- Turn on Google sign-in in Supabase and connect the repo to Vercel (steps in the README).
- Which emails are admins, and who belongs to each client team.

### How long a report stays fresh

AI answers move for three reasons, at different speeds:

1. **Random variation** every time you ask. This is why we ask 3 times and show a range. It is noise, not change.
2. **News and new web pages.** Assistants that search the web (ChatGPT, Gemini, Perplexity, Claude, AI Overviews) pick up new coverage within days. A launch, a crisis or a big campaign can shift answers within a week.
3. **Model updates.** Vendors update their models every few weeks to months. An update can shift answers overnight, even with no news.

**Working rule:** a report is a fair picture for **about 2–4 weeks** in a quiet period, and **less than a week** around big news about the client or a competitor. So: run weekly to catch shifts, send the client a monthly report, and press "Run now" after any big news. During the pilot we will measure the real figure: after the first few weekly runs, the app compares the week-to-week change against the repeat-to-repeat noise. If weekly changes are mostly noise, we can move to fortnightly runs and halve the cost.

### Risks I want you to know about

- **Free tiers are fine for the pilot, with limits.** Vercel Hobby is officially for personal, non-commercial use, and only allows scheduled jobs once a day (background jobs can still run up to 5 minutes each). The app works around this: pressing Run starts the worker straight away and it hands over to itself until the run is done, and a free Supabase scheduled job checks every minute for stuck work. Supabase Free pauses a project after a week with no activity (weekly runs keep it awake) and has 500 MB of storage, which is plenty for the pilot. Before the whole agency uses it, plan for **Vercel Pro (about US$20 a month per member who deploys)** and **Supabase Pro (US$25 a month)**.
- **Costs grow fast.** Cost = questions × assistants × repeats × runs. Doubling questions doubles cost. The app shows the estimate before anyone adds questions, and slice 3 adds a monthly budget cap per client that pauses runs instead of overspending.
- **Google AI Overviews has no official API.** We use SerpApi, a paid service that collects Google results, including AI Overviews. This is the standard industry approach, but it is a third party collecting Google pages, so we declare it in every report.
- **API answers differ a little from the chat apps.** The API with web search is the closest official equivalent to what people see in ChatGPT or Gemini, but it is not identical (personalisation, memory and app features are missing). We say so in the report.
- **Sample data must never reach a client.** Every sample screen has a yellow "Sample data" banner, and sample runs are marked in the database.
- **Prices change.** Vendor prices were checked on 8 Dec 2026. The app records real costs per run once live, so the estimate is replaced by actuals.

---

## Technical detail

### Architecture

```
Browser (staff, Google login)
   │
   ▼
Next.js 16 app on Vercel ── reads ──▶ Supabase Postgres (RLS per client)
   │                                     ▲
   │ "Run now" / Vercel Cron             │ writes answers, progress, cost
   ▼                                     │
/api/worker (serverless, up to ~5 min) ──┘
   │  claims tasks with claim_run_tasks() (FOR UPDATE SKIP LOCKED)
   ▼
Assistant adapters: OpenAI · Gemini · Perplexity · Anthropic · DeepSeek · SerpApi
```

**Why these tools.** Next.js + Vercel is the most common, best-documented way to ship a React app with server code, and Vercel was already chosen. Supabase gives Postgres, Google login and row-level security in one managed service, so client separation is enforced by the database, not just the app. The job queue is a Postgres table rather than a separate queue service: at our volume (hundreds to low thousands of tasks a run) Postgres handles it comfortably, and it means one less vendor, one less bill and one less thing to break. If volume grows 50×, the queue can move to Inngest or Upstash QStash without changing the screens.

### Job queue and the 10-minute target

- A run = questions × assistants × repeats tasks (30 × 6 × 3 = **540** per pilot client). Each task is a row in `run_tasks`.
- The worker claims tasks **per assistant** with a vendor-specific concurrency cap (3–8 in parallel, in `src/lib/assistants.ts`) so we stay under each vendor's rate limits.
- A claimed task has a 3-minute lease. If a worker crashes, the lease expires and another worker takes the task. Nothing is lost.
- Temporary failures (rate limit, 5xx, timeout) retry with exponential backoff and jitter, honouring `Retry-After`, up to 4 attempts. Bad keys or out-of-credit errors stop that assistant at once and show an admin-facing message.
- A run finishes as **done** when all tasks succeed, **partial** when some fail (the dashboard says how many and leaves them out of the maths), **failed** only if most fail.
- Throughput: with ~15 s per web-search answer and 5 in parallel, one assistant's 90 tasks take about 4.5 minutes, and all assistants run side by side, so a run finishes in about **5–7 minutes**. The progress bar reads `done_tasks / total_tasks` every few seconds.
- The worker starts immediately when someone presses Run. Each call works for up to ~4.5 minutes, then calls itself again until the queue is empty. A safety net restarts it if a call dies: on Vercel Hobby (cron once a day only) this is a Supabase `pg_cron` job calling the worker every minute; on Vercel Pro it can be a Vercel Cron every minute. The daily cron starts scheduled runs for clients that are due.

### 100 people at once

- Dashboards read a cached summary (`runs.summary`) written once at the end of each run, so opening a dashboard is one or two small queries, not 540 rows of maths.
- Only one active pull per client (database unique index), so two people pressing Run does not double the cost; the second person is taken to the running pull's progress. Each person can start at most 5 pulls an hour, and a client can have an optional monthly budget cap that blocks a pull which would go over it.
- Only one worker runs at a time (a lease row in `worker_leases`), so all pulls share one set of vendor rate limits. Two pulls at once still finish, but each takes longer.
- The website check is shared: if 20 people open a dashboard at once, it runs once and the result is reused for 6 hours.
- Supabase's connection pooler handles many short serverless connections.

### Data model (`supabase/migrations/`)

Migrations: `0001_init` (tables, queue, access rules), `0002_runs_billing` (domains, admin emails, prompt codes, billing columns, `run_billing` view, `finish_task`), `0003_tighten_function_access`, `0004_worker_lease`, `0005_billing_columns_only` (signed-in people may only change the two billing columns on a pull, and can only start pulls through the server). Seed: `supabase/seed/pilot_clients.sql`.

| Table | What it holds |
|---|---|
| `profiles` | Staff, with an app-wide role (`admin`, `member`). Created on first Google login; other domains are refused. |
| `clients` | Brand, aliases, website, competitors, key messages, schedule, alert settings, budget. Soft-deleted only. |
| `client_members` | Who can see each client, as `lead` or `member`. |
| `prompts` | The questions per client. Deactivated, not deleted, so history stays comparable. |
| `runs` | One row per run: status, progress counters, real cost, cached summary. |
| `run_tasks` | The job queue. Only the server can touch it. |
| `answers` | Every raw answer, its citations, cost and scores. |
| `alerts` | Big shifts, with acknowledgement. |
| `readiness_checks` | Website check history. |
| `share_links` | No-login report links: hashed token, expiry, revocation. |
| `audit_log` | Who did what, for admins. |

Row-level security: a person sees a client's rows only if they are a member of that client or an admin. Leads manage prompts, team and share links. Tested on Postgres 16 with `supabase/tests/smoke.sql` (queue claiming, one active run per client, member vs admin visibility, email domain restriction).

### Scoring

- **Mentions and position**: whole-word matching on brand names and aliases (longest first, so "Gamuda Land" is not also counted as "Gamuda"). Position = order of first mention among tracked brands.
- **Share of model** = a brand's mentions ÷ all tracked-brand mentions (one per answer per brand). **Mentioned in** = answers naming the brand ÷ all answers.
- **Spread**: each metric is computed per repeat pass; the dashboard shows the lowest and highest.
- **Tone and key messages**: rule-based now (fast, free, predictable). Slice 5 adds an LLM judge (Claude Haiku 5.5, about US$0.001 per answer) for tone, key-message match and factual errors, with the rules as fallback.
- **Alerts** (configurable per client): share of model moves 10+ points against the average of the last 4 runs; a competitor overtakes the client; the client drops out of the top 3 on a question where it is usually there; tone turns negative on 2+ questions; a factual error; a new source cited in 5%+ of answers.

### Assistant adapters (`src/lib/providers/index.ts`)

| Assistant | API | Search | Default model (env override) |
|---|---|---|---|
| ChatGPT | OpenAI Responses API | `web_search` tool, location MY | `OPENAI_MODEL` |
| Gemini | Gemini API `generateContent` | Grounding with Google Search | `GEMINI_MODEL` |
| Perplexity | Sonar chat completions | always on, location MY | `PERPLEXITY_MODEL` |
| Claude | Anthropic Messages API (official SDK) | `web_search_20260318` tool | `CLAUDE_MODEL` (default `claude-sonnet-5-5`) |
| DeepSeek | Chat completions | none: answers from training | `DEEPSEEK_MODEL` |
| AI Overviews | SerpApi `engine=google`, `gl=my` | n/a | n/a |

The adapters are written against each vendor's published API but **have not yet been run with live keys**. Slice 2 tests each one before any client data relies on it.

### Environment variables

Set in Vercel → Project → Settings → Environment Variables. Never commit them.

| Variable | Where it comes from |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API (e.g. `https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API keys → Publishable key |
| `SUPABASE_SECRET_KEY` | Same page → Secret keys. Server only. Never expose to the browser. |
| `OPENAI_API_KEY` | platform.openai.com → API keys |
| `GEMINI_API_KEY` | aistudio.google.com → Get API key (needs billing on for paid limits) |
| `PERPLEXITY_API_KEY` | perplexity.ai → Settings → API |
| `ANTHROPIC_API_KEY` | platform.claude.com → API keys |
| `DEEPSEEK_API_KEY` | platform.deepseek.com → API keys |
| `SERPAPI_API_KEY` | serpapi.com → Dashboard |
| `CRON_SECRET` | Any long random string. Protects the worker route. |

### Running costs (estimates, 8 Dec 2026 prices)

Per answer, including search fees and tokens: ChatGPT ~US$0.012, Gemini ~US$0.03 (first 5,000 grounded prompts a month free), Perplexity ~US$0.008, Claude ~US$0.045 on Sonnet, DeepSeek ~US$0.004, AI Overviews ~US$0.015 (SerpApi Developer plan, US$75 for 5,000 searches), plus ~US$0.001 to score.

Per pilot client (30 questions × 6 assistants × 3 repeats = 540 answers, ~US$10.80 a run): **weekly ≈ US$47 (RM206) a month; 4–5 a week ≈ US$211 (RM927) a month.** The in-app Running costs page recalculates as questions, assistants or schedules change.

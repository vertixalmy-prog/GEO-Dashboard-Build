# GEO Dashboard

Internal tool for Vox Group: shows how AI assistants (ChatGPT, Gemini, Perplexity, Claude, DeepSeek and Google AI Overviews) talk about our clients, benchmarks them against competitors, and lists what to fix.

**Status: slice 1.** The dashboard runs on sample data for the two pilot clients (Novartis Malaysia, Gamuda Land). The website readiness check is live. Real AI answers arrive in slice 2. See [docs/PLAN.md](docs/PLAN.md) for the plan, costs and decisions.

## Try it

```bash
npm install
npm run dev        # http://localhost:3000
```

No keys are needed for sample mode.

## Check it

```bash
npm test           # unit tests (scoring, alerts, costs, website check, pilot criteria)
npm run typecheck
npm run lint
npm run build
```

Database schema test (needs local Postgres 16):

```bash
psql -f supabase/tests/auth_stub.sql -f supabase/migrations/0001_init.sql -f supabase/tests/smoke.sql
```

## Where things live

| Path | What |
|---|---|
| `src/lib/clients/seed.ts` | Pilot clients, competitors, key messages, 30 starter questions each (public info only) |
| `src/lib/scoring/` | Scoring, run summaries, alerts, fix list |
| `src/lib/readiness/check.ts` | Website readiness check (robots.txt, sitemap, schema, readability) |
| `src/lib/providers/` | Official-API adapters per assistant, retries, sample-data generator |
| `src/lib/cost.ts`, `src/lib/assistants.ts` | Cost model and per-assistant prices |
| `src/app/` | Screens: clients, client dashboard, question detail, running costs, how it works |
| `supabase/migrations/` | Database schema with per-client access rules |

## Secrets

Copy `.env.example` to `.env.local` for local work. In production, set the same variables in Vercel. Never commit keys.

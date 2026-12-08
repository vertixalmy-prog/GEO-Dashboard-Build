# GEO Dashboard

Internal tool for Vox Group: shows how AI assistants (ChatGPT, Gemini, Perplexity, Claude, DeepSeek and Google AI Overviews) talk about our clients, benchmarks them against competitors, and lists what to fix.

**Status: slice 2.** Google login (wearevx.com and vertixal.com only), the Supabase database, "Run a new pull" with cost confirmation and a live progress bar, and per-pull cost records for billing. With no Supabase settings the app still runs on sample data. See [docs/PLAN.md](docs/PLAN.md) for the plan, costs and decisions.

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

## Go live (one-off setup)

0. **Database.** In a new, empty Supabase project: SQL Editor → New query → paste all of `supabase/setup/full_setup.sql` → Run. It creates every table and access rule, loads both pilot clients, and sets the admin email.
1. **Google sign-in.** Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application). Authorised redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`. Then Supabase → Authentication → Sign In / Providers → Google: paste the client ID and secret, and turn it on.
2. **Vercel.** Import this GitHub repo. Add the variables from `.env.example` (Settings → Environment Variables). Deploy.
3. **Supabase URLs.** Supabase → Authentication → URL Configuration: set Site URL to the Vercel address, and add `https://<your-vercel-address>/auth/callback` to Redirect URLs.
4. **Safety net for pulls** (Vercel Hobby only runs a cron once a day): in Supabase SQL editor, schedule a `pg_cron` job that POSTs to `https://<your-vercel-address>/api/worker` every minute with header `Authorization: Bearer <CRON_SECRET>` (see docs/PLAN.md).
5. **Admins and teams.** Add admin emails to `app_settings.admin_emails` before they first sign in; add people to client teams in `client_members`.

## Where things live

| Path | What |
|---|---|
| `src/lib/clients/seed.ts` | Pilot clients, competitors, key messages, 30 starter questions each (public info only) |
| `src/lib/scoring/` | Scoring, run summaries, alerts, fix list |
| `src/lib/readiness/check.ts` | Website readiness check (robots.txt, sitemap, schema, readability) |
| `src/lib/providers/` | Official-API adapters per assistant, retries, sample-data generator |
| `src/lib/cost.ts`, `src/lib/assistants.ts` | Cost model and per-assistant prices |
| `src/app/` | Screens: clients, client dashboard, question detail, running costs, how it works |
| `src/lib/live/` | Live data, starting pulls (`runs.ts`), the background worker (`worker.ts`) |
| `src/app/api/runs`, `src/app/api/worker`, `src/app/api/billing` | Start/track pulls, the worker, billing updates and CSV |
| `supabase/migrations/` | Database schema with per-client access rules |
| `supabase/seed/pilot_clients.sql` | The two pilot clients and their 30 questions each |

## Secrets

Copy `.env.example` to `.env.local` for local work. In production, set the same variables in Vercel. Never commit keys.

-- GEO Dashboard: complete database setup for a NEW, EMPTY Supabase project.
-- Paste all of this into Supabase -> SQL Editor -> New query, then press Run. Run it once.
-- Generated from supabase/migrations/0001-0005 and supabase/seed/pilot_clients.sql.


-- ===== supabase/migrations/0001_init.sql =====
-- GEO Dashboard: initial schema.
-- Every row of client work carries client_id, and Row Level Security makes sure people
-- only see clients they are a member of. Admins see everything.
-- Applied to the "GEO Dashboard" Supabase project (ap-southeast-1) on 8 Dec 2026.

create extension if not exists pgcrypto;

-- ---------- People and roles ----------
create type app_role as enum ('admin', 'member');      -- across the whole app
create type client_role as enum ('lead', 'member');    -- on one client

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text,
  role app_role not null default 'member',
  created_at timestamptz not null default now()
);

-- Only agency Google accounts can sign in. The allowed domain lives in app_settings.
create table app_settings (
  key text primary key,
  value jsonb not null
);
insert into app_settings (key, value) values ('allowed_email_domains', '[]'::jsonb);

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  domains jsonb := (select value from app_settings where key = 'allowed_email_domains');
  domain text := lower(split_part(new.email, '@', 2));
begin
  if jsonb_array_length(domains) > 0 and not (domains ? domain) then
    raise exception 'Only agency email addresses can sign in.';
  end if;
  insert into profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', new.email));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();

-- ---------- Clients ----------
create table clients (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (length(name) between 2 and 120),
  industry text not null,
  market text not null default 'Malaysia',
  country_code text not null default 'MY',
  website text not null check (website ~ '^https://'),
  brand jsonb not null,                 -- {name, aliases[], domains[]}
  competitors jsonb not null,           -- [{name, aliases[], domains[]}], at least 3 enforced in app
  key_messages text[] not null default '{}',
  schedule jsonb not null default '{"runsPerWeek":1,"repeats":3,"assistants":["chatgpt","gemini","perplexity","claude","deepseek","ai_overviews"]}',
  alert_settings jsonb not null default '{"shareShiftPts":10,"baselineRuns":4,"negativePrompts":2,"newSourceMinRate":5}',
  monthly_budget_usd numeric(10,2),     -- runs pause when this would be exceeded
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  archived_at timestamptz               -- soft delete, so nothing is lost
);

create table client_members (
  client_id uuid not null references clients (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role client_role not null default 'member',
  primary key (client_id, user_id)
);

create table prompts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients (id) on delete cascade,
  text text not null check (length(text) between 5 and 500),
  topic text not null default 'General',
  active boolean not null default true,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);
create index on prompts (client_id) where active;

-- ---------- Runs and the job queue ----------
create type run_status as enum ('queued', 'running', 'done', 'partial', 'failed', 'cancelled');
create type task_status as enum ('queued', 'running', 'done', 'failed');

create table runs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients (id) on delete cascade,
  kind text not null check (kind in ('scheduled', 'on_demand')),
  triggered_by uuid references profiles (id),
  status run_status not null default 'queued',
  total_tasks int not null default 0,
  done_tasks int not null default 0,
  failed_tasks int not null default 0,
  cost_usd numeric(10,4) not null default 0,
  summary jsonb,                         -- cached RunSummary for fast dashboards
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index on runs (client_id, created_at desc);
-- At most one active run per client, so double-clicks and two people pressing Run do not double the cost.
create unique index one_active_run_per_client on runs (client_id) where status in ('queued', 'running');

-- One task = one question, one assistant, one repeat.
create table run_tasks (
  id bigint generated always as identity primary key,
  run_id uuid not null references runs (id) on delete cascade,
  client_id uuid not null references clients (id) on delete cascade,
  prompt_id uuid not null references prompts (id) on delete cascade,
  assistant text not null,
  repeat int not null check (repeat between 1 and 10),
  status task_status not null default 'queued',
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text,
  unique (run_id, prompt_id, assistant, repeat)
);
create index on run_tasks (assistant, next_attempt_at) where status = 'queued';

-- Workers call this to take up to p_limit tasks for one assistant.
-- SKIP LOCKED lets many workers run at once without taking the same task twice.
-- A lease (locked_until) means a crashed worker's tasks are picked up again automatically.
create or replace function claim_run_tasks(p_assistant text, p_limit int, p_lease_seconds int default 180)
returns setof run_tasks language plpgsql security definer set search_path = public as $$
begin
  -- release expired leases
  update run_tasks set status = 'queued', locked_until = null
  where status = 'running' and locked_until < now();

  return query
  update run_tasks t set status = 'running', attempts = t.attempts + 1,
         locked_until = now() + make_interval(secs => p_lease_seconds)
  where t.id in (
    select id from run_tasks
    where assistant = p_assistant and status = 'queued' and next_attempt_at <= now()
    order by id
    limit p_limit
    for update skip locked
  )
  returning t.*;
end $$;
revoke all on function claim_run_tasks from public, anon, authenticated;

-- ---------- Results ----------
create table answers (
  id bigint generated always as identity primary key,
  run_id uuid not null references runs (id) on delete cascade,
  client_id uuid not null references clients (id) on delete cascade,
  prompt_id uuid not null references prompts (id) on delete cascade,
  assistant text not null,
  repeat int not null,
  text text not null default '',
  citations jsonb not null default '[]',
  model text,
  cost_usd numeric(10,5),
  error text,
  scored jsonb,            -- mentions, keyMessageHits, sourceDomains, accuracyFlags
  created_at timestamptz not null default now(),
  unique (run_id, prompt_id, assistant, repeat)
);
create index on answers (client_id, run_id);

create table alerts (
  id bigint generated always as identity primary key,
  client_id uuid not null references clients (id) on delete cascade,
  run_id uuid not null references runs (id) on delete cascade,
  kind text not null,
  severity text not null,
  title text not null,
  detail text not null,
  prompt_ids uuid[] not null default '{}',
  acknowledged_by uuid references profiles (id),
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);

create table readiness_checks (
  id bigint generated always as identity primary key,
  client_id uuid not null references clients (id) on delete cascade,
  result jsonb not null,
  checked_at timestamptz not null default now()
);

-- Links that let a client see a report without logging in. Only a hash of the token is stored.
create table share_links (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients (id) on delete cascade,
  run_id uuid not null references runs (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '30 days',
  revoked_at timestamptz,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);

create table audit_log (
  id bigint generated always as identity primary key,
  user_id uuid references profiles (id),
  client_id uuid references clients (id),
  action text not null,
  detail jsonb,
  at timestamptz not null default now()
);

-- ---------- Access rules ----------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function can_see_client(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (select 1 from client_members where client_id = c and user_id = auth.uid());
$$;

create or replace function is_client_lead(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (select 1 from client_members where client_id = c and user_id = auth.uid() and role = 'lead');
$$;

alter table profiles enable row level security;
alter table app_settings enable row level security;
alter table clients enable row level security;
alter table client_members enable row level security;
alter table prompts enable row level security;
alter table runs enable row level security;
alter table run_tasks enable row level security;
alter table answers enable row level security;
alter table alerts enable row level security;
alter table readiness_checks enable row level security;
alter table share_links enable row level security;
alter table audit_log enable row level security;

create policy "see own profile or admin" on profiles for select using (id = auth.uid() or is_admin());
create policy "admins manage profiles" on profiles for update using (is_admin());
create policy "admins manage settings" on app_settings for all using (is_admin());

create policy "members see client" on clients for select using (can_see_client(id) and archived_at is null or is_admin());
create policy "admins create clients" on clients for insert with check (is_admin());
create policy "leads edit client" on clients for update using (is_client_lead(id));

create policy "members see team" on client_members for select using (can_see_client(client_id));
create policy "leads manage team" on client_members for all using (is_client_lead(client_id));

create policy "members see prompts" on prompts for select using (can_see_client(client_id));
create policy "leads manage prompts" on prompts for all using (is_client_lead(client_id));

create policy "members see runs" on runs for select using (can_see_client(client_id));
-- Members may start an on-demand run; the server checks budget and rate limits first.
create policy "members start runs" on runs for insert with check (can_see_client(client_id) and kind = 'on_demand');

-- run_tasks: no policies, so only the server (service role) can touch the queue.

create policy "members see answers" on answers for select using (can_see_client(client_id));
create policy "members see alerts" on alerts for select using (can_see_client(client_id));
create policy "members acknowledge alerts" on alerts for update using (can_see_client(client_id));
create policy "members see readiness" on readiness_checks for select using (can_see_client(client_id));
create policy "leads manage share links" on share_links for all using (is_client_lead(client_id));
create policy "admins read audit" on audit_log for select using (is_admin());

-- ===== supabase/migrations/0002_runs_billing.sql =====
-- Slice 2: agency domains, admin emails, prompt codes, per-pull cost tracking for billing,
-- and one atomic function the worker calls after each answer.

update app_settings set value = '["wearevx.com", "vertixal.com"]'::jsonb where key = 'allowed_email_domains';
insert into app_settings (key, value) values ('admin_emails', '[]'::jsonb) on conflict (key) do nothing;

-- Admin emails become admins on first login.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  domains jsonb := coalesce((select value from app_settings where key = 'allowed_email_domains'), '[]'::jsonb);
  admins jsonb := coalesce((select value from app_settings where key = 'admin_emails'), '[]'::jsonb);
  em text := lower(new.email);
  domain text := split_part(em, '@', 2);
begin
  if jsonb_array_length(domains) > 0 and not (domains ? domain) and not (admins ? em) then
    raise exception 'Only agency email addresses can sign in.';
  end if;
  insert into profiles (id, email, full_name, role)
  values (new.id, em, coalesce(new.raw_user_meta_data ->> 'full_name', em),
          case when admins ? em then 'admin'::app_role else 'member'::app_role end)
  on conflict (id) do nothing;
  return new;
end $$;

-- Stable short codes for seeded prompts (e.g. nv01), unique per client.
alter table prompts add column if not exists code text;
create unique index if not exists prompts_client_code on prompts (client_id, code) where code is not null;

-- Billing: every pull records who asked, why, its estimated cost up front and its cost when done.
alter table runs
  add column if not exists reason text,
  add column if not exists estimated_cost_usd numeric(10,4),
  add column if not exists cost_by_assistant jsonb not null default '{}'::jsonb,
  add column if not exists billing_status text not null default 'unbilled'
    check (billing_status in ('unbilled', 'billed', 'not_billable')),
  add column if not exists billing_note text;

create policy "leads update billing" on runs for update using (is_client_lead(client_id));

create or replace view run_billing with (security_invoker = true) as
select r.id as run_id, c.name as client, c.slug as client_slug, r.kind, r.reason, r.status,
       r.created_at, r.finished_at, r.total_tasks, r.done_tasks, r.failed_tasks,
       r.estimated_cost_usd, r.cost_usd, r.cost_by_assistant, r.billing_status, r.billing_note,
       p.email as requested_by
from runs r
join clients c on c.id = r.client_id
left join profiles p on p.id = r.triggered_by;

-- Called by the worker after each task. Updates the task, the run's progress and cost in one
-- transaction, and returns true when the run has no work left.
create or replace function finish_task(
  p_task_id bigint, p_ok boolean, p_cost numeric, p_error text, p_retry_after_seconds int
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  t run_tasks%rowtype;
  r runs%rowtype;
begin
  select * into t from run_tasks where id = p_task_id for update;
  if not found then return false; end if;

  if p_ok then
    update run_tasks set status = 'done', locked_until = null, last_error = null where id = t.id;
    update runs set done_tasks = done_tasks + 1,
                    cost_usd = cost_usd + coalesce(p_cost, 0),
                    cost_by_assistant = jsonb_set(cost_by_assistant, array[t.assistant],
                      to_jsonb(coalesce((cost_by_assistant ->> t.assistant)::numeric, 0) + coalesce(p_cost, 0)))
    where id = t.run_id;
  elsif p_retry_after_seconds is not null and t.attempts < 4 then
    update run_tasks set status = 'queued', locked_until = null, last_error = p_error,
                         next_attempt_at = now() + make_interval(secs => p_retry_after_seconds)
    where id = t.id;
  else
    update run_tasks set status = 'failed', locked_until = null, last_error = p_error where id = t.id;
    update runs set failed_tasks = failed_tasks + 1 where id = t.run_id;
  end if;

  select * into r from runs where id = t.run_id;
  return r.done_tasks + r.failed_tasks >= r.total_tasks;
end $$;

-- Stop every remaining task for one assistant in a run (e.g. its API key is wrong),
-- so we do not make 90 calls that will all fail.
create or replace function fail_assistant_tasks(p_run_id uuid, p_assistant text, p_error text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with f as (
    update run_tasks set status = 'failed', last_error = p_error, locked_until = null
    where run_id = p_run_id and assistant = p_assistant and status in ('queued', 'running')
    returning 1
  ) select count(*) into n from f;
  update runs set failed_tasks = failed_tasks + n where id = p_run_id;
  return n;
end $$;

revoke all on function finish_task(bigint, boolean, numeric, text, int) from public, anon, authenticated;
revoke all on function fail_assistant_tasks(uuid, text, text) from public, anon, authenticated;
revoke all on function claim_run_tasks(text, int, int) from public, anon, authenticated;

-- ===== supabase/migrations/0003_tighten_function_access.sql =====
-- Security advisor follow-up.
-- handle_new_user is only for the auth trigger: nobody should call it through the API.
revoke execute on function handle_new_user() from public, anon, authenticated;
-- The access helpers are used inside row-level security rules, so signed-in users must keep
-- EXECUTE. They only answer "can I (the caller) see this client?", which reveals nothing new.
-- Logged-out visitors have no reason to call them.
revoke execute on function is_admin() from public, anon;
revoke execute on function can_see_client(uuid) from public, anon;
revoke execute on function is_client_lead(uuid) from public, anon;
grant execute on function is_admin() to authenticated;
grant execute on function can_see_client(uuid) to authenticated;
grant execute on function is_client_lead(uuid) to authenticated;

-- ===== supabase/migrations/0004_worker_lease.sql =====
-- One background worker at a time, so we never exceed each AI vendor's rate limits.
-- A lease expires on its own, so a crashed worker never blocks the queue for long.
create table worker_leases (
  name text primary key,
  holder uuid not null,
  expires_at timestamptz not null
);
alter table worker_leases enable row level security;  -- no policies: server only

create or replace function acquire_worker_lease(p_holder uuid, p_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare got uuid;
begin
  insert into worker_leases (name, holder, expires_at)
  values ('main', p_holder, now() + make_interval(secs => p_seconds))
  on conflict (name) do update set holder = excluded.holder, expires_at = excluded.expires_at
    where worker_leases.expires_at < now() or worker_leases.holder = p_holder
  returning holder into got;
  return coalesce(got = p_holder, false);
end $$;

create or replace function release_worker_lease(p_holder uuid)
returns void language sql security definer set search_path = public as $$
  update worker_leases set expires_at = now() where name = 'main' and holder = p_holder;
$$;

revoke all on function acquire_worker_lease(uuid, int) from public, anon, authenticated;
revoke all on function release_worker_lease(uuid) from public, anon, authenticated;

-- ===== supabase/migrations/0005_billing_columns_only.sql =====
-- Client leads may mark a pull as billed, but must not be able to change its cost, status or
-- progress. Limit what signed-in people can update on runs to the two billing columns.
-- (The server's worker uses the secret key, which is not affected.)
revoke update on runs from anon, authenticated;
grant update (billing_status, billing_note) on runs to authenticated;

-- Members start pulls through the server (which checks budget and rate limits), never directly.
drop policy if exists "members start runs" on runs;
revoke insert on runs from anon, authenticated;

-- ===== supabase/seed/pilot_clients.sql =====
-- Pilot clients and their starter questions. Safe to run more than once.

insert into clients (slug, name, industry, market, country_code, website, brand, competitors, key_messages, schedule)
values ('novartis-malaysia', 'Novartis Malaysia', 'Pharmaceuticals', 'Malaysia', 'MY', 'https://www.novartis.com/my-en/about/novartis-malaysia', '{"name":"Novartis","aliases":["Novartis Malaysia","Novartis Corporation (Malaysia)"],"domains":["novartis.com"]}'::jsonb, '[{"name":"Pfizer","aliases":["Pfizer Malaysia"],"domains":["pfizer.com","pfizer.com.my"]},{"name":"Roche","aliases":["Roche Malaysia","Roche Diagnostics"],"domains":["roche.com","roche.com.my"]},{"name":"AstraZeneca","aliases":["Astra Zeneca","AstraZeneca Malaysia","AZ Malaysia"],"domains":["astrazeneca.com","astrazeneca.com.my"]}]'::jsonb,
        array['reimagining medicine to improve and extend people''s lives']::text[], '{"runsPerWeek":1,"repeats":3,"assistants":["chatgpt","gemini","perplexity","claude","deepseek","ai_overviews"]}'::jsonb)
on conflict (slug) do update set brand = excluded.brand, competitors = excluded.competitors,
  key_messages = excluded.key_messages, website = excluded.website;

insert into prompts (client_id, code, topic, text)
select c.id, v.code, v.topic, v.text from clients c, (values
  ('nv01', 'Reputation', 'What do you know about Novartis Malaysia?'),
  ('nv02', 'Reputation', 'Is Novartis a trustworthy pharmaceutical company in Malaysia?'),
  ('nv03', 'Reputation', 'What is Novartis known for?'),
  ('nv04', 'Reputation', 'What is the mission of Novartis?'),
  ('nv05', 'Reputation', 'How does Novartis contribute to healthcare in Malaysia?'),
  ('nv06', 'Reputation', 'Has Novartis been involved in any controversies?'),
  ('nv07', 'Category leaders', 'Which are the top pharmaceutical companies in Malaysia?'),
  ('nv08', 'Category leaders', 'Which pharma companies are leading in innovative medicines in Southeast Asia?'),
  ('nv09', 'Category leaders', 'Which multinational pharmaceutical companies have the biggest presence in Malaysia?'),
  ('nv10', 'Category leaders', 'Which pharmaceutical companies invest most in research and development?'),
  ('nv11', 'Category leaders', 'Which drug companies are most innovative in 2026?'),
  ('nv12', 'Category leaders', 'Which pharma companies are leaders in cell and gene therapy?'),
  ('nv13', 'Therapy areas', 'Which companies make leading heart failure medicines available in Malaysia?'),
  ('nv14', 'Therapy areas', 'Who are the leading companies in breast cancer treatment?'),
  ('nv15', 'Therapy areas', 'Which pharmaceutical companies focus on cardiovascular disease?'),
  ('nv16', 'Therapy areas', 'Which companies develop treatments for psoriasis and other immune diseases?'),
  ('nv17', 'Therapy areas', 'Which companies are working on new treatments for high cholesterol?'),
  ('nv18', 'Therapy areas', 'Which pharma companies are known for radioligand therapy for cancer?'),
  ('nv19', 'Access and community', 'Which pharmaceutical companies run patient access programmes in Malaysia?'),
  ('nv20', 'Access and community', 'Which pharma companies partner with the Malaysian Ministry of Health?'),
  ('nv21', 'Access and community', 'Which pharmaceutical companies support medicine access in low and middle income countries?'),
  ('nv22', 'Access and community', 'Which pharma companies are the most ethical?'),
  ('nv23', 'Access and community', 'Which drug makers have the best sustainability and ESG records?'),
  ('nv24', 'Employer', 'What are the best pharmaceutical companies to work for in Malaysia?'),
  ('nv25', 'Employer', 'Is Novartis a good place to work?'),
  ('nv26', 'Employer', 'Which pharma companies offer the best graduate programmes in Malaysia?'),
  ('nv27', 'Comparisons', 'Novartis vs Pfizer: how do they compare?'),
  ('nv28', 'Comparisons', 'How does Novartis compare with Roche in oncology?'),
  ('nv29', 'Comparisons', 'AstraZeneca or Novartis: which is more innovative?'),
  ('nv30', 'Comparisons', 'Which pharmaceutical companies are running clinical trials in Malaysia?')
) as v(code, topic, text)
where c.slug = 'novartis-malaysia'
on conflict (client_id, code) where code is not null do update set text = excluded.text, topic = excluded.topic;

insert into clients (slug, name, industry, market, country_code, website, brand, competitors, key_messages, schedule)
values ('gamuda-land', 'Gamuda Land', 'Property development', 'Malaysia', 'MY', 'https://www.gamudaland.com.my/blog/who-is-gamuda-land', '{"name":"Gamuda Land","aliases":["Gamuda"],"domains":["gamudaland.com.my","gamuda.com.my"]}'::jsonb, '[{"name":"Sime Darby Property","aliases":["Sime Darby"],"domains":["simedarbyproperty.com"]},{"name":"IOI Properties","aliases":["IOI Property","IOI Properties Group"],"domains":["ioiproperties.com.my"]},{"name":"S P Setia","aliases":["SP Setia","Setia"],"domains":["spsetia.com"]},{"name":"Eco World","aliases":["EcoWorld","Eco World Development"],"domains":["ecoworld.my"]}]'::jsonb,
        array['responsible town-maker']::text[], '{"runsPerWeek":1,"repeats":3,"assistants":["chatgpt","gemini","perplexity","claude","deepseek","ai_overviews"]}'::jsonb)
on conflict (slug) do update set brand = excluded.brand, competitors = excluded.competitors,
  key_messages = excluded.key_messages, website = excluded.website;

insert into prompts (client_id, code, topic, text)
select c.id, v.code, v.topic, v.text from clients c, (values
  ('gl01', 'Reputation', 'What do you know about Gamuda Land?'),
  ('gl02', 'Reputation', 'Is Gamuda Land a reliable property developer?'),
  ('gl03', 'Reputation', 'What is Gamuda Land known for?'),
  ('gl04', 'Reputation', 'What are Gamuda Land''s best-known townships?'),
  ('gl05', 'Reputation', 'What do buyers say about Gamuda Land''s build quality?'),
  ('gl06', 'Reputation', 'Has Gamuda Land had any problems with late delivery or defects?'),
  ('gl07', 'Category leaders', 'Who are the top property developers in Malaysia?'),
  ('gl08', 'Category leaders', 'Which Malaysian developers build the best townships?'),
  ('gl09', 'Category leaders', 'Which property developers in Malaysia are most sustainable?'),
  ('gl10', 'Category leaders', 'Which developers win the most property awards in Malaysia?'),
  ('gl11', 'Category leaders', 'Which Malaysian developers are known for smart, connected townships?'),
  ('gl12', 'Category leaders', 'Which developers are the most trusted by Malaysian home buyers?'),
  ('gl13', 'Buying advice', 'Best township to buy a family home in Klang Valley?'),
  ('gl14', 'Buying advice', 'Where should a first-time buyer look for a landed home near Kuala Lumpur?'),
  ('gl15', 'Buying advice', 'Which new launches in Selangor are worth buying in 2026?'),
  ('gl16', 'Buying advice', 'Which developers offer good value homes for young families in Malaysia?'),
  ('gl17', 'Buying advice', 'Which property developers in Malaysia have the best after-sales service?'),
  ('gl18', 'Buying advice', 'Which townships near Kuala Lumpur have the best green spaces and parks?'),
  ('gl19', 'Buying advice', 'Is it a good time to buy property in Malaysia?'),
  ('gl20', 'Places', 'What is Gamuda Cove like as a place to live?'),
  ('gl21', 'Places', 'Is Twentyfive.7 in Kota Kemuning a good place to live?'),
  ('gl22', 'Places', 'Best places to live in Semenyih or Kota Kemuning?'),
  ('gl23', 'Places', 'Which developers are building in Johor near the Rapid Transit System Link?'),
  ('gl24', 'Sustainability and community', 'Which Malaysian developers are leaders in green building and ESG?'),
  ('gl25', 'Sustainability and community', 'What does responsible town-making mean in property development?'),
  ('gl26', 'Sustainability and community', 'Which developers in Malaysia invest in community and placemaking?'),
  ('gl27', 'Comparisons', 'Gamuda Land vs Sime Darby Property: which is better?'),
  ('gl28', 'Comparisons', 'How does Gamuda Land compare with S P Setia?'),
  ('gl29', 'Comparisons', 'Eco World or Gamuda Land: which developer has better townships?'),
  ('gl30', 'Comparisons', 'IOI Properties vs Gamuda Land for long-term property value?')
) as v(code, topic, text)
where c.slug = 'gamuda-land'
on conflict (client_id, code) where code is not null do update set text = excluded.text, topic = excluded.topic;

-- ===== supabase/migrations/0006_explicit_api_grants.sql =====
-- Newer Supabase projects no longer give the app's roles access to new tables automatically.
-- Grant it explicitly. Row-level security still decides which ROWS each person sees.
grant usage on schema public to authenticated, service_role;

-- The server (secret key) runs the worker and starts pulls.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on function claim_run_tasks(text, int, int), finish_task(bigint, boolean, numeric, text, int),
  fail_assistant_tasks(uuid, text, text), acquire_worker_lease(uuid, int), release_worker_lease(uuid)
  to service_role;

-- Signed-in people: read what RLS allows; change only what the policies allow.
grant select on all tables in schema public to authenticated;
grant insert, update, delete on clients, client_members, prompts, alerts, share_links, app_settings, profiles
  to authenticated;
grant usage on all sequences in schema public to authenticated;
-- Pulls: billing columns only, and never started directly (see 0005).
revoke insert, update, delete on runs from authenticated;
grant update (billing_status, billing_note) on runs to authenticated;
-- Internal tables stay closed to signed-in people.
revoke all on run_tasks, worker_leases, audit_log from authenticated;
grant select on audit_log to authenticated; -- RLS: admins only

-- Logged-out visitors get nothing.
revoke all on all tables in schema public from anon;

-- ===== Admins: these emails become admins on first sign-in =====
update app_settings set value = '["nabil@vertixal.com"]'::jsonb where key = 'admin_emails';

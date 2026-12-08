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

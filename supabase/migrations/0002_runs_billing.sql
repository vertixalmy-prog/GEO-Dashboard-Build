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

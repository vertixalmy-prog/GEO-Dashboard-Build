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

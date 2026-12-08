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

-- Run once in the Supabase SQL editor AFTER the app is live on Vercel.
-- Every minute, nudges the background worker so a pull never stalls (Vercel Hobby only
-- allows its own scheduled job once a day). Replace both placeholders first.
--   <APP_URL>      e.g. https://geo-dashboard.vercel.app
--   <CRON_SECRET>  the same value as CRON_SECRET in Vercel
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'geo-worker-safety-net',
  '* * * * *',
  $$
  select net.http_post(
    url := '<APP_URL>/api/worker',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>')
  )
  where exists (select 1 from public.run_tasks where status in ('queued', 'running'));
  $$
);
-- To remove it later: select cron.unschedule('geo-worker-safety-net');

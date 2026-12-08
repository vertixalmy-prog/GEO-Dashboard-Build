-- Smoke test for 0002: run after auth_stub.sql, 0001, 0002 (and without smoke.sql).
update app_settings set value='["boss@gmail.com"]' where key='admin_emails';
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','Boss@gmail.com','{}');
select email, role from profiles;
do $$ begin insert into auth.users values (gen_random_uuid(),'x@gmail.com','{}'); raise notice 'BUG'; exception when others then raise notice 'ok: %', sqlerrm; end $$;
insert into auth.users values (gen_random_uuid(),'staff@wearevx.com','{}');
insert into clients (slug,name,industry,website,brand,competitors) values ('c1','C1','x','https://x.com','{}','[]');
insert into prompts (client_id,text,code) select id,'What do you know?','nv01' from clients;
insert into runs (client_id,kind,total_tasks,estimated_cost_usd) select id,'on_demand',3,0.3 from clients;
insert into run_tasks (run_id,client_id,prompt_id,assistant,repeat) select r.id,r.client_id,p.id,'chatgpt',g from runs r, prompts p, generate_series(1,3) g;
select count(*) from claim_run_tasks('chatgpt', 3);
select finish_task(1, true, 0.012, null, null) as done1;
select finish_task(2, false, null, 'busy', 5) as retry2;
select finish_task(3, false, null, 'bad', null) as fail3;
select status, attempts, last_error from run_tasks order by id;
select fail_assistant_tasks((select id from runs), 'chatgpt', 'key wrong') as stopped;
select client, done_tasks, failed_tasks, cost_usd, cost_by_assistant from run_billing;

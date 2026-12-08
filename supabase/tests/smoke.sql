-- Smoke test for 0001_init.sql against plain Postgres 16. Run: auth_stub.sql, then the migration, then this file.
insert into auth.users values ('00000000-0000-0000-0000-000000000001','a@agency.my','{}'), ('00000000-0000-0000-0000-000000000002','b@agency.my','{}');
update profiles set role='admin' where email='a@agency.my';
insert into clients (slug,name,industry,website,brand,competitors) values ('novartis-malaysia','Novartis Malaysia','Pharma','https://x.com','{}','[]');
insert into prompts (client_id,text) select id,'What do you know about Novartis?' from clients;
insert into runs (client_id,kind,status) select id,'on_demand','queued' from clients;
insert into run_tasks (run_id,client_id,prompt_id,assistant,repeat) select r.id,r.client_id,p.id,'chatgpt',g from runs r, prompts p, generate_series(1,3) g;
select count(*) as claimed from claim_run_tasks('chatgpt', 2);
select count(*) as claimed_again from claim_run_tasks('chatgpt', 5);
-- second active run for same client must fail
do $$ begin insert into runs (client_id,kind) select id,'on_demand' from clients; raise notice 'BUG: duplicate run allowed'; exception when unique_violation then raise notice 'ok: one active run per client'; end $$;
-- RLS as member with no membership
create role tester; grant usage on schema public to tester; grant select on all tables in schema public to tester; grant execute on all functions in schema public to tester;
set role tester; set request.uid = '00000000-0000-0000-0000-000000000002';
select count(*) as member_sees_clients from clients;
set request.uid = '00000000-0000-0000-0000-000000000001';
select count(*) as admin_sees_clients from clients;
reset role;
-- domain restriction
update app_settings set value='["agency.my"]' where key='allowed_email_domains';
do $$ begin insert into auth.users values (gen_random_uuid(),'x@gmail.com','{}'); raise notice 'BUG: outside domain allowed'; exception when others then raise notice 'ok: %', sqlerrm; end $$;

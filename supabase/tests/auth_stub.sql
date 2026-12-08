-- Minimal stand-in for Supabase auth, so the migration can be tested on plain Postgres.
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true),'')::uuid $$;
create role anon; create role authenticated;

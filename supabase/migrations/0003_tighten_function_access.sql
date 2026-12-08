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

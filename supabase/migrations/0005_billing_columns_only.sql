-- Client leads may mark a pull as billed, but must not be able to change its cost, status or
-- progress. Limit what signed-in people can update on runs to the two billing columns.
-- (The server's worker uses the secret key, which is not affected.)
revoke update on runs from anon, authenticated;
grant update (billing_status, billing_note) on runs to authenticated;

-- Members start pulls through the server (which checks budget and rate limits), never directly.
drop policy if exists "members start runs" on runs;
revoke insert on runs from anon, authenticated;

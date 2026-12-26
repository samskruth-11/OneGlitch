-- The email outbox's sweep, every minute (pg_cron + pg_net, the way
-- Supabase's docs schedule an Edge Function, read 24 Dec 2026).
--
-- Each minute, in order:
--   1. pg_cron runs the job below as postgres.
--   2. If nothing in email_outbox is due (no pending row whose time has
--      come, no claim whose lease ran out), it stops there: no request.
--   3. Otherwise pg_net POSTs to the email-outbox Edge Function with the
--      header x-outbox-token. pg_net sends after the job's transaction
--      commits and keeps the response in net._http_response for 6 hours.
--   4. The function asks email_outbox_token_ok whether the token is right,
--      then sweeps (supabase/functions/email-outbox/handler.ts).
--
-- The token: 32 random bytes made by the database (the same way as the
-- checkout and sign-in limits' keys), kept in Vault as email_outbox_token.
-- Nobody types or sees it, and it can only start a sweep of emails that are
-- already due. Supabase's docs suggest sending the project's secret key
-- instead; that key can do anything, and pg_net keeps request headers in
-- net.http_request_queue until they're sent, so the smallest key that does
-- the job is used.
-- The function's address: the Vault secret project_url (the docs' name),
-- the project's public https://<ref>.supabase.co, added once per project.
-- Without it, the job's run fails (cron.job_run_details shows it) and
-- nothing else happens.
-- What can go wrong: the function is down or slow → the request fails or
-- times out, the rows stay due, and the next minute tries again. Two runs
-- at once can't send one email twice (claim_emails skips locked rows).

create extension if not exists pg_cron with schema pg_catalog;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'email_outbox_token')
  then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'email_outbox_token',
      'Sent by the email-outbox-sweep cron job; checked by email_outbox_token_ok'
    );
  end if;
end $$;

-- True when candidate is the Vault token. Compares SHA-256 hashes, so the
-- time it takes doesn't depend on how much of the token was right.
-- security definer: it reads Vault, which service_role can't. It returns
-- only true or false.
create function public.email_outbox_token_ok(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select extensions.digest(s.decrypted_secret, 'sha256')
              = extensions.digest(candidate, 'sha256')
     from vault.decrypted_secrets s
     where s.name = 'email_outbox_token'),
    false);
$$;

revoke all on function public.email_outbox_token_ok(text)
  from public, anon, authenticated;
grant execute on function public.email_outbox_token_ok(text) to service_role;

-- Scheduling under a name replaces any job of that name, so running this
-- again (a branch, a reset) keeps one job.
select cron.schedule(
  'email-outbox-sweep',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'project_url') || '/functions/v1/email-outbox',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-outbox-token', (select decrypted_secret from vault.decrypted_secrets
                         where name = 'email_outbox_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
  where exists (
    select 1 from public.email_outbox e
    where (e.status = 'pending' and e.next_attempt_at <= now())
       or (e.status = 'sending' and e.claimed_until < now()));
  $job$
);

-- pg_cron keeps every run's record and never deletes it; a run a minute is
-- 1,440 rows a day. A week is kept (the docs' suggestion).
select cron.schedule(
  'cron-run-history-cleanup',
  '17 3 * * *',
  $job$ delete from cron.job_run_details where end_time < now() - interval '7 days' $job$
);

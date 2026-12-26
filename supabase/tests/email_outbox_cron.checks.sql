-- Checks for migration 20261224103000_email_outbox_cron. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql): pg_net only sends after a commit, so the
-- requests queued here are never sent. Each check raises an error when it
-- fails, so reaching the last line means every check passed. The token's
-- value is compared, never selected out.

-- 1–2. The jobs are scheduled; the token exists and has its shape.
do $$
begin
  assert exists (select 1 from cron.job
                 where jobname = 'email-outbox-sweep' and schedule = '* * * * *'
                   and command like '%/functions/v1/email-outbox%'
                   and command like '%x-outbox-token%' and active),
    'the email-outbox-sweep job is missing or different';
  assert exists (select 1 from cron.job
                 where jobname = 'cron-run-history-cleanup' and active),
    'the run-history clean-up job is missing';
  assert (select count(*) from cron.job
          where jobname = 'email-outbox-sweep') = 1, 'the sweep job is there twice';

  -- 2.
  assert exists (select 1 from vault.decrypted_secrets
                 where name = 'email_outbox_token'
                   and decrypted_secret ~ '^[0-9a-f]{64}$'),
    'the outbox token is missing or not 64 hex characters';
end $$;

-- 3–4. Only the right token passes; only service_role may ask.
do $$
declare f regprocedure := 'public.email_outbox_token_ok(text)'::regprocedure;
begin
  assert public.email_outbox_token_ok(
    (select decrypted_secret from vault.decrypted_secrets
     where name = 'email_outbox_token')), 'the right token was refused';
  assert not public.email_outbox_token_ok(repeat('0', 64)),
    'a wrong token was accepted';
  assert not public.email_outbox_token_ok(null), 'no token was accepted';

  -- 4.
  assert not has_function_privilege('anon', f, 'execute'), 'anon can call it';
  assert not has_function_privilege('authenticated', f, 'execute'),
    'authenticated can call it';
  assert has_function_privilege('service_role', f, 'execute'),
    'service_role cannot call it';
end $$;

-- 5–6. The job calls the function only while an email is due.
do $$
declare
  job text := (select command from cron.job
               where jobname = 'email-outbox-sweep');
  queued bigint;
  o uuid;
begin
  -- Nothing due: every live row pushed an hour out (rolled back after).
  update public.email_outbox set next_attempt_at = now() + interval '1 hour'
  where status = 'pending';
  update public.email_outbox set claimed_until = now() + interval '1 hour'
  where status = 'sending';

  select count(*) into queued from net.http_request_queue;
  execute job;
  assert (select count(*) from net.http_request_queue) = queued,
    'the job called the function with nothing due';

  -- 6. One email due: one request, to the function, with the token.
  insert into public.orders (checkout_key, shop_id, customer_name,
    customer_phone, customer_email, total_paise)
  values (gen_random_uuid(),
          (select id from public.shops where slug = 'kesari-oven'),
          'Test Customer', '9876543210', 'test@example.com', 4000)
  returning id into o;
  insert into public.email_outbox (kind, order_id, payload)
  values ('receipt', o, '{}');

  execute job;
  assert (select count(*) from net.http_request_queue) = queued + 1,
    'the job did not call the function with an email due';
  assert exists (
    select 1 from net.http_request_queue q
    where q.url like 'https://%/functions/v1/email-outbox'
      and q.method = 'POST'
      and public.email_outbox_token_ok(q.headers ->> 'x-outbox-token')),
    'the request has the wrong address or token';

  -- 7. While a used-up quota blocks the sender
  -- (20261224190000_email_quota_block): no request, even with one due.
  update public.email_sender_state
  set blocked_until = now() + interval '1 hour',
      blocked_by = 'daily_quota_exceeded';
  execute job;
  assert (select count(*) from net.http_request_queue) = queued + 1,
    'the job called the function while the sender is blocked';
  update public.email_sender_state set blocked_until = null, blocked_by = null;
end $$;

select 'all 7 checks passed' as result;

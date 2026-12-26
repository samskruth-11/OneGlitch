-- Checks for migration 20261224190000_email_quota_block. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed. Each block that sets
-- the sender's block clears it again, so later files can still claim.

-- 1. Only service_role reads the sender's state; RLS is on.
do $$
begin
  assert (select relrowsecurity from pg_class
          where oid = 'public.email_sender_state'::regclass), 'RLS is off';
  assert not has_table_privilege('anon', 'public.email_sender_state',
    'select, insert, update, delete, truncate'), 'anon has a privilege';
  assert not has_table_privilege('authenticated', 'public.email_sender_state',
    'select, insert, update, delete, truncate'), 'authenticated has a privilege';
  assert has_table_privilege('service_role', 'public.email_sender_state',
    'select'), 'service_role cannot read it';
  assert not has_table_privilege('service_role', 'public.email_sender_state',
    'insert, delete, truncate'), 'service_role may add or delete rows';
  assert (select count(*) from public.email_sender_state) = 1,
    'not exactly one state row';
  assert (select command like '%email_sender_state%' from cron.job
          where jobname = 'email-outbox-sweep'),
    'the sweep job does not check the block';
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- A paid test order with an email (its receipt queued).
do $$
declare
  shop uuid := current_setting('thela.shop')::uuid;
  o uuid;
begin
  update public.email_sender_state set blocked_until = null, blocked_by = null;
  insert into public.orders (checkout_key, shop_id, customer_name,
    customer_phone, customer_email, total_paise)
  values (gen_random_uuid(), shop, 'Test Customer', '9876543210',
          'test@example.com', 4000)
  returning id into o;
  insert into public.order_items (order_id, product_name, qty,
    unit_price_paise)
  values (o, '{"en": "Milk bread"}', 1, 4000);
  insert into public.deliveries (order_id, shop_id, address)
  values (o, shop, '12 Test Road, Hubli 580020');
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckQB', 4000);
  perform public.record_razorpay_event('evt_CheckQB1', 'payment.captured',
    'order_CheckQB', 'pay_CheckQB1', 4000);
  perform set_config('thela.oQ', o::text, true);
end $$;

-- 2–3. A daily quota gives the attempt back, waits until 00:05 UTC, and
-- blocks every claim (even a due row) until then.
do $$
declare
  c record;
  n int;
  reset timestamptz := (date_trunc('day', now() at time zone 'utc')
                        + interval '1 day 5 minutes') at time zone 'utc';
begin
  select * into c from public.claim_emails(10, 'order_CheckQB', null);
  assert c.attempts = 1, format('first claim: attempts %s', c.attempts);
  assert public.finish_email(c.id, c.claim_id, 'quota',
    'daily_quota_exceeded') = 'pending', 'a quota did not go back to pending';
  assert (select attempts = 0 and next_attempt_at = reset
                 and last_error = 'daily_quota_exceeded'
          from public.email_outbox where id = c.id),
    'a daily quota spent an attempt or waits for the wrong time';
  assert (select blocked_until = reset and blocked_by = 'daily_quota_exceeded'
          from public.email_sender_state), 'the sender is not blocked';

  -- 3.
  update public.email_outbox set next_attempt_at = now() - interval '1 second'
  where id = c.id;
  select count(*) into n from public.claim_emails(10, null, null);
  assert n = 0, 'an email was claimed while the sender is blocked';
end $$;

-- 4–5. A monthly quota blocks for one day at a time (its reset date isn't
-- known: 20261224194000_monthly_quota_probe); a later daily quota never
-- shortens that block.
do $$
declare
  c record;
  reset timestamptz := now() + interval '1 day';
begin
  update public.email_sender_state set blocked_until = null, blocked_by = null;
  select * into c from public.claim_emails(10, 'order_CheckQB', null);
  perform public.finish_email(c.id, c.claim_id, 'quota',
    'monthly_quota_exceeded');
  assert (select attempts = 0 and next_attempt_at = reset
          from public.email_outbox where id = c.id),
    'a monthly quota spent an attempt or waits for the wrong time';
  assert (select blocked_until = reset
                 and blocked_by = 'monthly_quota_exceeded'
          from public.email_sender_state),
    'the sender is not blocked for one day';

  -- 5.
  update public.email_outbox
  set status = 'sending', attempts = 1, claim_id = gen_random_uuid(),
      claimed_until = now() + interval '5 minutes'
  where id = c.id
  returning claim_id into c.claim_id;
  perform public.finish_email(c.id, c.claim_id, 'quota',
    'daily_quota_exceeded');
  assert (select blocked_until >= reset from public.email_sender_state),
    'a daily quota shortened a monthly block';
end $$;

-- 6. However long it lasts, a quota never turns an email 'failed'.
do $$
declare c record;
begin
  update public.email_sender_state set blocked_until = null, blocked_by = null;
  update public.email_outbox
  set attempts = 7, next_attempt_at = now() - interval '1 second'
  where order_id = current_setting('thela.oQ')::uuid;
  select * into c from public.claim_emails(10, 'order_CheckQB', null);
  assert c.attempts = 8, format('expected the 8th attempt, got %s', c.attempts);
  assert public.finish_email(c.id, c.claim_id, 'quota',
    'monthly_quota_exceeded') = 'pending', 'the 8th quota refusal gave up';
  assert (select status = 'pending' and attempts = 7
          from public.email_outbox where id = c.id),
    'a quota on the last attempt failed the email';
  update public.email_sender_state set blocked_until = null, blocked_by = null;
end $$;

reset role;

select 'all 6 checks passed' as result;

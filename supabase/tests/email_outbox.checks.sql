-- Checks for migration 20261224102000_email_outbox. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed. Every claim here names
-- its own order, so live rows waiting in the outbox are never touched.

-- 1. Only service_role works the outbox; the old receipt functions are gone.
do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.email_payload(text, uuid)'::regprocedure,
    'public.claim_emails(integer, text, text)'::regprocedure,
    'public.finish_email(uuid, uuid, text, text, text)'::regprocedure] loop
    assert not has_function_privilege('anon', f, 'execute'),
      format('anon can call %s', f);
    assert not has_function_privilege('authenticated', f, 'execute'),
      format('authenticated can call %s', f);
    assert has_function_privilege('service_role', f, 'execute'),
      format('service_role cannot call %s', f);
  end loop;
  assert (select relrowsecurity from pg_class
          where oid = 'public.email_outbox'::regclass), 'RLS is off';
  assert not has_table_privilege('anon', 'public.email_outbox',
    'select, insert, update, delete, truncate'), 'anon has a privilege';
  assert not has_table_privilege('authenticated', 'public.email_outbox',
    'select, insert, update, delete, truncate'), 'authenticated has a privilege';
  assert not has_table_privilege('service_role', 'public.email_outbox',
    'delete'), 'service_role may delete';
  assert to_regprocedure('public.receipt_for(text)') is null
     and to_regprocedure('public.mark_receipt_sent(text)') is null,
    'the old receipt functions are still there';
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- Test orders as checkout saves them: R and L have an email, N doesn't.
do $$
declare
  shop uuid := current_setting('thela.shop')::uuid;
  o uuid;
  t record;
begin
  for t in select * from (values ('R', 'test@example.com', 13000),
                                 ('N', null, 4000),
                                 ('L', 'test@example.com', 4000)) v(k, email, total)
  loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), shop, 'Test Customer', '9876543210',
            t.email, t.total)
    returning id into o;
    if t.k = 'R' then
      insert into public.order_items (order_id, product_name, qty,
        unit_price_paise)
      values (o, '{"en": "Toor dal"}', 1, 5000),
             (o, '{"en": "Milk bread"}', 2, 4000);
    else
      insert into public.order_items (order_id, product_name, qty,
        unit_price_paise)
      values (o, '{"en": "Milk bread"}', 1, 4000);
    end if;
    insert into public.deliveries (order_id, shop_id, address)
    values (o, shop, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_CheckO' || t.k, t.total);
    perform set_config('thela.o' || t.k, o::text, true);
  end loop;
end $$;

-- 2–4. Nothing queued before payment; paying queues one receipt (none
-- without an email); a redelivery adds nothing.
do $$
begin
  assert public.email_payload('receipt', current_setting('thela.oR')::uuid)
    is null, 'a receipt for an unpaid order';
  assert not exists (select 1 from public.email_outbox
                     where order_id = current_setting('thela.oR')::uuid),
    'queued before payment';

  perform public.record_razorpay_event('evt_CheckOR1', 'payment.captured',
    'order_CheckOR', 'pay_CheckOR1', 13000);
  perform public.record_razorpay_event('evt_CheckON1', 'payment.captured',
    'order_CheckON', 'pay_CheckON1', 4000);
  perform public.record_razorpay_event('evt_CheckOR1', 'payment.captured',
    'order_CheckOR', 'pay_CheckOR1', 13000);

  assert (select count(*) from public.email_outbox
          where order_id = current_setting('thela.oR')::uuid
            and kind = 'receipt' and status = 'pending' and attempts = 0) = 1,
    'paying did not queue exactly one receipt';
  assert not exists (select 1 from public.email_outbox
                     where order_id = current_setting('thela.oN')::uuid),
    'a receipt queued for an order without an email';
end $$;

-- 5. The receipt has what the email shows, lines sorted by name.
do $$
declare r jsonb :=
  public.email_payload('receipt', current_setting('thela.oR')::uuid);
begin
  assert r ->> 'to' = 'test@example.com', 'wrong recipient';
  assert r -> 'shop' ->> 'name' is not null
     and r -> 'shop' ->> 'city' is not null, 'no shop name or city';
  assert r ->> 'razorpayPaymentId' = 'pay_CheckOR1', 'wrong payment id';
  assert r ->> 'paidAt' is not null, 'no paid time';
  assert r -> 'customer' ->> 'address' = '12 Test Road, Hubli 580020',
    'wrong address';
  assert (r ->> 'totalPaise')::int = 13000, 'wrong total';
  assert r ->> 'orderPath' = '/store/kesari-oven/order/'
    || (select view_token from public.orders
        where id = current_setting('thela.oR')::uuid), 'wrong orderPath';
  assert r -> 'lines' = '[
    {"name": "Milk bread", "quantity": 2, "unitPricePaise": 4000},
    {"name": "Toor dal", "quantity": 1, "unitPricePaise": 5000}
  ]'::jsonb, format('wrong lines: %s', r -> 'lines');
end $$;

-- 6–8. A claim takes the row once; a stranger's finish is stale; a retry
-- waits a minute and isn't due before that.
do $$
declare
  c record;
  n int;
begin
  select * into c from public.claim_emails(10, 'order_CheckOR', 'receipt');
  assert c.id is not null and c.attempts = 1
     and c.payload ->> 'to' = 'test@example.com', 'the claim did not come back';
  select count(*) into n from public.claim_emails(10, 'order_CheckOR', null);
  assert n = 0, 'a claimed row was claimed again';

  -- 7.
  assert public.finish_email(c.id, gen_random_uuid(), 'sent') = 'stale',
    'a finish with another claim id was accepted';

  -- 8.
  assert public.finish_email(c.id, c.claim_id, 'retry', 'application_error')
    = 'pending', 'a retry did not go back to pending';
  assert (select next_attempt_at = now() + interval '1 minute'
                 and last_error = 'application_error' and claim_id is null
          from public.email_outbox where id = c.id),
    'the first retry does not wait one minute';
  select count(*) into n from public.claim_emails(10, 'order_CheckOR', null);
  assert n = 0, 'a row was claimed before its retry time';
end $$;

-- 9–10. A daily quota waits until after midnight UTC without spending the
-- attempt (more in email_quota_block.checks.sql); a release gives the
-- attempt back.
do $$
declare c record;
begin
  update public.email_outbox set next_attempt_at = now() - interval '1 second'
  where order_id = current_setting('thela.oR')::uuid;
  select * into c from public.claim_emails(10, 'order_CheckOR', null);
  assert c.attempts = 2, format('second claim: attempts %s', c.attempts);
  perform public.finish_email(c.id, c.claim_id, 'quota', 'daily_quota_exceeded');
  assert (select next_attempt_at > date_trunc('day', now() at time zone 'utc')
                                     at time zone 'utc' + interval '1 day'
                 and attempts = 1
          from public.email_outbox where id = c.id),
    'a daily quota is retried before midnight UTC or spent the attempt';
  -- Lift the sender's block so the claims below can run.
  update public.email_sender_state set blocked_until = null, blocked_by = null;

  -- 10.
  update public.email_outbox set next_attempt_at = now() - interval '1 second'
  where id = c.id;
  select * into c from public.claim_emails(10, 'order_CheckOR', null);
  assert c.attempts = 2, format('third claim: attempts %s', c.attempts);
  assert public.finish_email(c.id, c.claim_id, 'release') = 'pending',
    'a release did not go back to pending';
  assert (select attempts from public.email_outbox where id = c.id) = 1,
    'a release counted the attempt';
end $$;

-- 11–12. Sent is final and stamps the payment; a second finish is stale.
do $$
declare c record;
begin
  select * into c from public.claim_emails(10, 'order_CheckOR', null);
  assert public.finish_email(c.id, c.claim_id, 'sent', null, 're_check_1')
    = 'sent', 'the send was not recorded';
  assert (select status = 'sent' and sent_at is not null
                 and resend_id = 're_check_1' and last_error is null
          from public.email_outbox where id = c.id), 'the row is not sent';
  assert (select receipt_sent_at from public.payments
          where razorpay_order_id = 'order_CheckOR') is not null,
    'the payment does not show the receipt as sent';
  -- 12.
  assert public.finish_email(c.id, c.claim_id, 'retry') = 'stale',
    'a sent email was finished again';
end $$;

-- 13–15. A lease that ran out is claimed again (the old claim is stale);
-- the 8th failed attempt gives up; a sender lost after it is given up.
do $$
declare
  c record;
  c2 record;
begin
  perform public.record_razorpay_event('evt_CheckOL1', 'payment.captured',
    'order_CheckOL', 'pay_CheckOL1', 4000);
  select * into c from public.claim_emails(10, 'order_CheckOL', null);
  update public.email_outbox set claimed_until = now() - interval '1 second'
  where id = c.id;
  select * into c2 from public.claim_emails(10, 'order_CheckOL', null);
  assert c2.id = c.id and c2.claim_id <> c.claim_id and c2.attempts = 2,
    'a lease that ran out was not claimed again';
  assert public.finish_email(c.id, c.claim_id, 'sent') = 'stale',
    'the first claim could still finish';

  -- 14.
  update public.email_outbox set attempts = 7 where id = c.id;
  assert public.finish_email(c2.id, c2.claim_id, 'retry', 'validation_error')
    = 'pending', 'the 7th attempt gave up';
  update public.email_outbox set next_attempt_at = now() - interval '1 second'
  where id = c.id;
  select * into c2 from public.claim_emails(10, 'order_CheckOL', null);
  assert c2.attempts = 8, format('expected the 8th attempt, got %s', c2.attempts);
  assert public.finish_email(c2.id, c2.claim_id, 'retry', 'validation_error')
    = 'failed', 'the 8th failed attempt did not give up';
  assert (select status = 'failed' and last_error = 'validation_error'
          from public.email_outbox where id = c.id), 'the row is not failed';

  -- 15.
  update public.email_outbox
  set status = 'sending', claim_id = gen_random_uuid(),
      claimed_until = now() - interval '1 second'
  where id = c.id;
  perform public.claim_emails(10, 'order_CheckOL', null);
  assert (select status from public.email_outbox where id = c.id) = 'failed',
    'a lost sender after the last attempt was not given up';
end $$;

-- 16. The table refuses a sent row without its time, and a second receipt.
do $$
begin
  begin
    update public.email_outbox set sent_at = null
    where order_id = current_setting('thela.oR')::uuid;
    raise exception 'FAIL: a sent row without a time';
  exception when check_violation then null;
  end;
  begin
    insert into public.email_outbox (kind, order_id, payload)
    values ('receipt', current_setting('thela.oR')::uuid, '{}');
    raise exception 'FAIL: a second receipt for one order';
  exception when unique_violation then null;
  end;
end $$;

reset role;

select 'all 16 checks passed' as result;

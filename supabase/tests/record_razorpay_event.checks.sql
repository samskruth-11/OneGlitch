-- Checks for migration 20261211053702_record_razorpay_event (Step 29a).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.

-- 1. Only service_role may call it (its sixth argument, captured_at, came
-- with migration 20261224101000_order_paid_at).
do $$
declare f regprocedure :=
  'public.record_razorpay_event(text, text, text, text, integer, timestamptz)'::regprocedure;
begin
  assert not has_function_privilege('anon', f, 'execute'), 'anon can call it';
  assert not has_function_privilege('authenticated', f, 'execute'),
    'authenticated can call it';
  assert has_function_privilege('service_role', f, 'execute'),
    'service_role cannot call it';
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- Two test orders with their payments rows, as checkout saves them.
do $$
declare o uuid;
begin
  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), current_setting('thela.shop')::uuid,
          'Test Customer', '9876543210', 8000)
  returning id into o;
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckA', 8000);

  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), current_setting('thela.shop')::uuid,
          'Test Customer', '9876543210', 4000)
  returning id into o;
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckB', 4000);
end $$;

-- 2–4. A captured payment marks the order paid, once.
do $$
declare
  r text;
  p public.payments;
begin
  r := public.record_razorpay_event('evt_Check1', 'payment.captured',
    'order_CheckA', 'pay_CheckA1', 8000);
  select * into p from public.payments where razorpay_order_id = 'order_CheckA';
  assert r = 'paid', format('captured: expected paid, got %s', r);
  assert p.status = 'paid' and p.razorpay_payment_id = 'pay_CheckA1',
    'the payment was not marked paid';
  assert exists (select 1 from public.webhook_events
                 where event_id = 'evt_Check1' and type = 'payment.captured'),
    'the event was not recorded';

  -- 3. The same event delivered again changes nothing.
  r := public.record_razorpay_event('evt_Check1', 'payment.captured',
    'order_CheckA', 'pay_CheckA2', 8000);
  assert r = 'duplicate', format('repeat: expected duplicate, got %s', r);
  assert (select razorpay_payment_id from public.payments
          where razorpay_order_id = 'order_CheckA') = 'pay_CheckA1',
    'a repeated event changed the payment';

  -- 4. A late failure (an earlier attempt) never undoes a payment.
  r := public.record_razorpay_event('evt_Check2', 'payment.failed',
    'order_CheckA', 'pay_CheckA0', 8000);
  assert r = 'unchanged', format('late failure: expected unchanged, got %s', r);
  assert (select status from public.payments
          where razorpay_order_id = 'order_CheckA') = 'paid',
    'a late failure undid the payment';
end $$;

-- 5–6. A failed attempt, then a success on the same Razorpay order.
do $$
declare r text;
begin
  r := public.record_razorpay_event('evt_Check3', 'payment.failed',
    'order_CheckB', 'pay_CheckB1', 4000);
  assert r = 'failed', format('failure: expected failed, got %s', r);
  assert (select status from public.payments
          where razorpay_order_id = 'order_CheckB') = 'failed',
    'the failure was not recorded on the payment';

  -- 6. A captured amount that differs from ours is not paid against.
  r := public.record_razorpay_event('evt_Check4', 'payment.captured',
    'order_CheckB', 'pay_CheckB2', 100);
  assert r = 'amount_mismatch', format('expected amount_mismatch, got %s', r);
  assert (select status from public.payments
          where razorpay_order_id = 'order_CheckB') = 'failed',
    'a wrong amount changed the payment';

  r := public.record_razorpay_event('evt_Check5', 'payment.captured',
    'order_CheckB', 'pay_CheckB2', 4000);
  assert r = 'paid', format('retry success: expected paid, got %s', r);
end $$;

-- 7–8. Events we can't act on are kept, so Razorpay stops sending them.
do $$
declare r text;
begin
  r := public.record_razorpay_event('evt_Check6', 'payment.captured',
    'order_NotOurs', 'pay_NotOurs', 4000);
  assert r = 'unknown_order', format('expected unknown_order, got %s', r);
  r := public.record_razorpay_event('evt_Check7', 'refund.created',
    null, null, null);
  assert r = 'ignored', format('expected ignored, got %s', r);
  assert (select count(*) from public.webhook_events
          where event_id in ('evt_Check6', 'evt_Check7')) = 2,
    'events we cannot act on were not kept';
end $$;

-- 9. All or nothing: if the payment can't be updated, the event isn't
-- recorded either, so Razorpay's retry gets another go.
do $$
declare o uuid;
begin
  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), current_setting('thela.shop')::uuid,
          'Test Customer', '9876543210', 3000)
  returning id into o;
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckC', 3000);

  begin
    -- pay_CheckA1 already paid order A: the unique payment id refuses it.
    perform public.record_razorpay_event('evt_Check8', 'payment.captured',
      'order_CheckC', 'pay_CheckA1', 3000);
    raise exception 'FAIL: a payment id was used twice';
  exception when unique_violation then null;
  end;
  assert not exists (select 1 from public.webhook_events
                     where event_id = 'evt_Check8'),
    'the event was recorded although its change failed';
end $$;

reset role;

select 'all 9 checks passed' as result;

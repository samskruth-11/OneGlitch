-- Checks for migration 20261224100000_unmatched_payment_events. Run on the
-- hosted database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed.

-- 1. The public API roles can't reach the review table; RLS is on.
do $$
begin
  assert (select relrowsecurity from pg_class
          where oid = 'public.unmatched_payment_events'::regclass),
    'RLS is off on unmatched_payment_events';
  assert not has_table_privilege('anon', 'public.unmatched_payment_events',
    'select, insert, update, delete, truncate'), 'anon has a privilege';
  assert not has_table_privilege('authenticated',
    'public.unmatched_payment_events',
    'select, insert, update, delete, truncate'), 'authenticated has a privilege';
  assert not has_table_privilege('service_role',
    'public.unmatched_payment_events', 'delete'), 'service_role may delete';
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
          'Test Customer', '9876543210', 6000)
  returning id into o;
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckUA', 6000);

  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), current_setting('thela.shop')::uuid,
          'Test Customer', '9876543210', 7000)
  returning id into o;
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckUB', 7000);
end $$;

-- 2–4. A capture on a Razorpay order we don't know is kept, once.
do $$
declare
  r text;
  before bigint := (select count(*) from public.unmatched_payment_events);
begin
  r := public.record_razorpay_event('evt_CheckU1', 'payment.captured',
    'order_CheckUNotOurs', 'pay_CheckU1', 5000);
  assert r = 'unknown_order', format('expected unknown_order, got %s', r);
  assert exists (select 1 from public.unmatched_payment_events
                 where event_id = 'evt_CheckU1' and reason = 'unknown_order'
                   and razorpay_payment_id = 'pay_CheckU1'
                   and amount_paise = 5000 and payment_id is null
                   and reviewed_at is null),
    'the unknown order was not kept for review';

  -- 3. Razorpay delivers it again: still one row.
  r := public.record_razorpay_event('evt_CheckU1', 'payment.captured',
    'order_CheckUNotOurs', 'pay_CheckU1', 5000);
  assert r = 'duplicate', format('redelivery: expected duplicate, got %s', r);

  -- 4. Sent again by hand (a new event id, the same payment): still one row.
  r := public.record_razorpay_event('evt_CheckU2', 'payment.captured',
    'order_CheckUNotOurs', 'pay_CheckU1', 5000);
  assert r = 'unknown_order', format('resend: expected unknown_order, got %s', r);
  assert (select count(*) from public.unmatched_payment_events) - before = 1,
    'a repeated event added a second review row';
end $$;

-- 5. A different amount is kept with both amounts; the payment is unchanged.
do $$
declare r text;
begin
  r := public.record_razorpay_event('evt_CheckU3', 'payment.captured',
    'order_CheckUA', 'pay_CheckUA1', 100);
  assert r = 'amount_mismatch', format('expected amount_mismatch, got %s', r);
  assert exists (
    select 1 from public.unmatched_payment_events u
    join public.payments p on p.id = u.payment_id
    where u.event_id = 'evt_CheckU3' and u.reason = 'amount_mismatch'
      and u.amount_paise = 100 and u.expected_paise = 6000
      and p.razorpay_order_id = 'order_CheckUA'),
    'the amount mismatch was not kept with both amounts';
  assert (select status from public.payments
          where razorpay_order_id = 'order_CheckUA') = 'created',
    'a wrong amount changed the payment';
end $$;

-- 6–7. A second capture on a paid order is kept; the first payment stays.
do $$
declare r text;
begin
  r := public.record_razorpay_event('evt_CheckU4', 'payment.captured',
    'order_CheckUB', 'pay_CheckUB1', 7000);
  assert r = 'paid', format('first capture: expected paid, got %s', r);

  -- 7. The same payment sent again by hand: paid, nothing to review.
  r := public.record_razorpay_event('evt_CheckU5', 'payment.captured',
    'order_CheckUB', 'pay_CheckUB1', 7000);
  assert r = 'paid', format('same payment again: expected paid, got %s', r);
  assert not exists (select 1 from public.unmatched_payment_events
                     where event_id = 'evt_CheckU5'),
    'the same payment again was kept for review';

  r := public.record_razorpay_event('evt_CheckU6', 'payment.captured',
    'order_CheckUB', 'pay_CheckUB2', 7000);
  assert r = 'second_payment', format('expected second_payment, got %s', r);
  assert exists (select 1 from public.unmatched_payment_events
                 where event_id = 'evt_CheckU6' and reason = 'second_payment'
                   and razorpay_payment_id = 'pay_CheckUB2'),
    'the second capture was not kept for review';
  assert (select razorpay_payment_id from public.payments
          where razorpay_order_id = 'order_CheckUB') = 'pay_CheckUB1',
    'a second capture replaced the first payment';
end $$;

-- 8. A failure on an order we don't know moved no money: not kept.
do $$
declare r text;
begin
  r := public.record_razorpay_event('evt_CheckU7', 'payment.failed',
    'order_CheckUNotOurs2', 'pay_CheckU7', 5000);
  assert r = 'unknown_order', format('expected unknown_order, got %s', r);
  assert not exists (select 1 from public.unmatched_payment_events
                     where event_id = 'evt_CheckU7'),
    'a failure on an unknown order was kept for review';
end $$;

reset role;

select 'all 8 checks passed' as result;

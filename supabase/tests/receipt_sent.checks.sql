-- Checks for migration 20261211134500_receipt_sent (Receipts e).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.

-- 1. Only service_role may call the two new functions.
do $$
declare
  f regprocedure;
begin
  foreach f in array array['public.receipt_for(text)'::regprocedure,
                           'public.mark_receipt_sent(text)'::regprocedure] loop
    assert not has_function_privilege('anon', f, 'execute'),
      format('anon can call %s', f);
    assert not has_function_privilege('authenticated', f, 'execute'),
      format('authenticated can call %s', f);
    assert has_function_privilege('service_role', f, 'execute'),
      format('service_role cannot call %s', f);
  end loop;
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- Two test orders as checkout saves them (two lines, an address, a payment):
-- R has an email, N doesn't (an order from before emails).
do $$
declare
  shop uuid := current_setting('thela.shop')::uuid;
  o uuid;
begin
  insert into public.orders (checkout_key, shop_id, customer_name,
    customer_phone, customer_email, total_paise)
  values (gen_random_uuid(), shop, 'Test Customer', '9876543210',
          'test@example.com', 13000)
  returning id into o;
  insert into public.order_items (order_id, product_name, qty, unit_price_paise)
  values (o, '{"en": "Toor dal"}', 1, 5000),
         (o, '{"en": "Milk bread"}', 2, 4000);
  insert into public.deliveries (order_id, shop_id, address)
  values (o, shop, '12 Test Road, Hubli 580020');
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckR', 13000);

  insert into public.orders (checkout_key, shop_id, customer_name,
    customer_phone, customer_email, total_paise)
  values (gen_random_uuid(), shop, 'Test Customer', '9876543210', null, 4000)
  returning id into o;
  insert into public.order_items (order_id, product_name, qty, unit_price_paise)
  values (o, '{"en": "Milk bread"}', 1, 4000);
  insert into public.deliveries (order_id, shop_id, address)
  values (o, shop, '12 Test Road, Hubli 580020');
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckN', 4000);
end $$;

-- 2–3. Nothing to send before the payment is paid; paying stamps paid_at.
do $$
begin
  assert public.receipt_for('order_CheckR') is null,
    'a receipt for an unpaid order';
  assert not public.mark_receipt_sent('order_CheckR'),
    'an unpaid order was marked sent';

  perform public.record_razorpay_event('evt_CheckR1', 'payment.captured',
    'order_CheckR', 'pay_CheckR1', 13000);
  assert (select paid_at from public.payments
          where razorpay_order_id = 'order_CheckR') is not null,
    'paying did not stamp paid_at';
end $$;

-- 4. The receipt has what the email shows, lines sorted by name.
do $$
declare r jsonb := public.receipt_for('order_CheckR');
begin
  assert r ->> 'to' = 'test@example.com', 'wrong recipient';
  assert r -> 'shop' ->> 'name' is not null
     and r -> 'shop' ->> 'city' is not null, 'no shop name or city';
  assert r ->> 'razorpayPaymentId' = 'pay_CheckR1', 'wrong payment id';
  assert r ->> 'paidAt' is not null, 'no paid time';
  assert r -> 'customer' ->> 'address' = '12 Test Road, Hubli 580020',
    'wrong address';
  assert (r ->> 'totalPaise')::int = 13000, 'wrong total';
  assert r -> 'lines' = '[
    {"name": "Milk bread", "quantity": 2, "unitPricePaise": 4000},
    {"name": "Toor dal", "quantity": 1, "unitPricePaise": 5000}
  ]'::jsonb, format('wrong lines: %s', r -> 'lines');
end $$;

-- 5–6. Marking sent works once; after it there is nothing to send, even
-- when Razorpay delivers the event again.
do $$
declare sent_at timestamptz;
begin
  assert public.mark_receipt_sent('order_CheckR'), 'the first mark failed';
  select receipt_sent_at into sent_at from public.payments
  where razorpay_order_id = 'order_CheckR';
  assert not public.mark_receipt_sent('order_CheckR'),
    'a second mark said it marked';
  assert (select receipt_sent_at from public.payments
          where razorpay_order_id = 'order_CheckR') = sent_at,
    'a second mark moved the time';

  assert public.record_razorpay_event('evt_CheckR1', 'payment.captured',
    'order_CheckR', 'pay_CheckR1', 13000) = 'duplicate', 'not a duplicate';
  assert public.receipt_for('order_CheckR') is null,
    'a receipt again after it was sent';
end $$;

-- 7. A paid order without an email has nothing to send.
do $$
begin
  perform public.record_razorpay_event('evt_CheckN1', 'payment.captured',
    'order_CheckN', 'pay_CheckN1', 4000);
  assert public.receipt_for('order_CheckN') is null,
    'a receipt for an order without an email';
end $$;

-- 8. The table itself refuses a sent mark on a payment that isn't paid.
do $$
begin
  begin
    update public.payments set status = 'failed'
    where razorpay_order_id = 'order_CheckR';
    raise exception 'FAIL: a sent receipt on a failed payment';
  exception when check_violation then null;
  end;
end $$;

reset role;

select 'all 8 checks passed' as result;

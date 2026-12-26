-- Checks for migration 20261224101000_order_paid_at. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed.

-- 1. Members read orders.paid_at; nobody but the trigger writes it; the
-- board's index is there.
do $$
begin
  assert has_column_privilege('authenticated', 'public.orders', 'paid_at',
    'select'), 'members cannot read orders.paid_at';
  assert not has_column_privilege('authenticated', 'public.orders', 'paid_at',
    'update'), 'members can write orders.paid_at';
  assert not has_column_privilege('service_role', 'public.orders', 'paid_at',
    'update'), 'service_role can write orders.paid_at';
  assert exists (
    select 1 from pg_indexes
    where schemaname = 'public' and indexname = 'orders_shop_id_paid_at_id_idx'
      and indexdef like '%(shop_id, paid_at DESC, id DESC) WHERE (paid_at IS NOT NULL)'),
    'the board''s paid-time index is missing or different';
end $$;

-- 2. The backfill: every paid payment has a paid time, and its order the
-- same one; no unpaid order has one.
do $$
begin
  assert not exists (select 1 from public.payments
                     where status = 'paid' and paid_at is null),
    'a paid payment has no paid time';
  assert not exists (
    select 1 from public.payments p join public.orders o on o.id = p.order_id
    where p.status = 'paid' and o.paid_at is distinct from p.paid_at),
    'an order''s paid time differs from its payment''s';
  assert not exists (
    select 1 from public.orders o
    where o.paid_at is not null
      and not exists (select 1 from public.payments p
                      where p.order_id = o.id and p.status = 'paid')),
    'an unpaid order has a paid time';
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- Three test orders with their payments rows, as checkout saves them.
do $$
declare
  o uuid;
  n int;
begin
  for n in 1..3 loop
    insert into public.orders
      (checkout_key, shop_id, customer_name, customer_phone, total_paise)
    values (gen_random_uuid(), current_setting('thela.shop')::uuid,
            'Test Customer', '9876543210', 5000)
    returning id into o;
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_CheckPT' || n, 5000);
  end loop;
end $$;

-- 3–4. The capture's own time is the paid time, on the payment and the
-- order, and a second capture doesn't move it.
do $$
declare
  t timestamptz := now() - interval '3 minutes';
  r text;
begin
  r := public.record_razorpay_event('evt_CheckPT1', 'payment.captured',
    'order_CheckPT1', 'pay_CheckPT1', 5000, t);
  assert r = 'paid', format('expected paid, got %s', r);
  assert (select paid_at from public.payments
          where razorpay_order_id = 'order_CheckPT1') = t,
    'the payment''s paid time is not the capture''s';
  assert (select o.paid_at from public.orders o
          join public.payments p on p.order_id = o.id
          where p.razorpay_order_id = 'order_CheckPT1') = t,
    'the order''s paid time is not the capture''s';

  -- 4. A second capture later: kept for review, paid time unchanged.
  r := public.record_razorpay_event('evt_CheckPT2', 'payment.captured',
    'order_CheckPT1', 'pay_CheckPT1b', 5000, now());
  assert r = 'second_payment', format('expected second_payment, got %s', r);
  assert (select o.paid_at from public.orders o
          join public.payments p on p.order_id = o.id
          where p.razorpay_order_id = 'order_CheckPT1') = t,
    'a second capture moved the paid time';
end $$;

-- 5–6. No capture time → now(); a time in the future → now().
do $$
begin
  perform public.record_razorpay_event('evt_CheckPT3', 'payment.captured',
    'order_CheckPT2', 'pay_CheckPT2', 5000);
  assert (select o.paid_at from public.orders o
          join public.payments p on p.order_id = o.id
          where p.razorpay_order_id = 'order_CheckPT2') = now(),
    'a missing capture time did not fall back to now()';

  perform public.record_razorpay_event('evt_CheckPT4', 'payment.captured',
    'order_CheckPT3', 'pay_CheckPT3', 5000, now() + interval '1 day');
  assert (select paid_at from public.payments
          where razorpay_order_id = 'order_CheckPT3') = now(),
    'a capture time in the future was kept';
end $$;

-- 7. A paid time can't be changed once set, not even by the server.
do $$
begin
  begin
    update public.payments set paid_at = now() - interval '1 year'
    where razorpay_order_id = 'order_CheckPT1';
    raise exception 'FAIL: a payment''s paid time was changed';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- 8. A paid payment without a paid time is refused.
do $$
declare o uuid;
begin
  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), current_setting('thela.shop')::uuid,
          'Test Customer', '9876543210', 5000)
  returning id into o;
  begin
    insert into public.payments
      (order_id, razorpay_order_id, razorpay_payment_id, status, amount_paise)
    values (o, 'order_CheckPT4', 'pay_CheckPT4', 'paid', 5000);
    raise exception 'FAIL: a paid payment without a paid time';
  exception when check_violation then null;
  end;
end $$;

reset role;

-- 9. Not by the table's owner either (on the order's copy).
do $$
begin
  begin
    update public.orders o set paid_at = now() - interval '1 year'
    from public.payments p
    where p.order_id = o.id and p.razorpay_order_id = 'order_CheckPT1';
    raise exception 'FAIL: an order''s paid time was changed';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

select 'all 9 checks passed' as result;

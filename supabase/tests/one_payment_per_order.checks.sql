-- Checks for migration 20261210061527_one_payment_per_order (Step 28b).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.

-- 1. order_id is unique on payments, and its old plain index is gone.
do $$
begin
  assert exists (select 1 from pg_constraint
                 where conrelid = 'public.payments'::regclass
                   and conname = 'payments_order_id_key'
                   and contype = 'u'), 'payments.order_id is not unique';
  assert to_regclass('public.payments_order_id_idx') is null,
    'the old payments_order_id_idx is still there';
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- 2. A second payments row for the same order is refused; a skipped insert
-- (on conflict do nothing, as the server sends it) keeps the first row.
do $$
declare
  o uuid;
begin
  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), current_setting('thela.shop')::uuid,
          'Test Customer', '9876543210', 8000)
  returning id into o;
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_Check1', 8000);

  begin
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_Check2', 8000);
    raise exception 'FAIL: a second payments row for one order';
  exception when unique_violation then null;
  end;

  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_Check3', 8000)
  on conflict (order_id) do nothing;
  assert (select razorpay_order_id from public.payments where order_id = o)
    = 'order_Check1', 'a skipped insert changed the saved row';
end $$;

reset role;

select 'all 2 checks passed' as result;

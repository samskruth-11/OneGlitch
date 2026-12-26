-- Checks for migration 20261210060933_checkout_key (Step 28a).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.
-- Since migration 20261225100000_drop_create_order only the table's rules
-- are checked here: the function that replayed a checkout by its key is
-- gone (place_order, which keys a checkout by its cart, has its own checks).

-- 1. Every order has a key, and a key belongs to one order.
do $$
begin
  assert (select attnotnull from pg_attribute
          where attrelid = 'public.orders'::regclass
            and attname = 'checkout_key'), 'checkout_key may be null';
  assert exists (select 1 from pg_constraint
                 where conrelid = 'public.orders'::regclass
                   and conname = 'orders_checkout_key_key'
                   and contype = 'u'), 'checkout_key is not unique';
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- 2. An order can't be saved without a key.
do $$
begin
  insert into public.orders (shop_id, customer_name, customer_phone, total_paise)
  values (current_setting('thela.shop')::uuid, 'Test Customer',
          '9876543210', 100);
  raise exception 'FAIL: an order without a key was saved';
exception when not_null_violation then null;
end $$;

reset role;

select 'all 2 checks passed' as result;

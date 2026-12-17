-- Checks for migration 20261210060933_checkout_key (Step 28a).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.
-- Kept runnable against the live schema: since migration customer_email
-- create_order takes an email after the phone, so each call passes one.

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

-- 2. Only service_role may call the new function; the old one is gone.
do $$
declare f regprocedure :=
  'public.create_order(uuid, text, text, text, text, text, jsonb)'::regprocedure;
begin
  assert to_regprocedure('public.create_order(text, text, text, text, jsonb)')
    is null, 'the old create_order is still there';
  assert not has_function_privilege('anon', f, 'execute'), 'anon can call it';
  assert not has_function_privilege('authenticated', f, 'execute'),
    'authenticated can call it';
  assert has_function_privilege('service_role', f, 'execute'),
    'service_role cannot call it';
end $$;

-- Test data, set up as the owner before switching roles: two in-stock
-- products of one shop, and that shop's id.
select set_config('thela.p1', (select slug from public.products
  where shop_id = (select id from public.shops where slug = 'kesari-oven')
    and in_stock order by slug limit 1), true);
select set_config('thela.p2', (select slug from public.products
  where shop_id = (select id from public.shops where slug = 'kesari-oven')
    and in_stock order by slug offset 1 limit 1), true);
select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);
select set_config('thela.key', gen_random_uuid()::text, true);

set local role service_role;

-- 3. An order can't be saved without a key.
do $$
begin
  insert into public.orders (shop_id, customer_name, customer_phone, total_paise)
  values (current_setting('thela.shop')::uuid, 'Test Customer',
          '9876543210', 100);
  raise exception 'FAIL: an order without a key was saved';
exception when not_null_violation then null;
end $$;

-- 4. The same request with the same key twice (lines in another order the
-- second time) gives back the first order and saves nothing new.
do $$
declare
  key uuid := current_setting('thela.key')::uuid;
  p1 text := current_setting('thela.p1');
  p2 text := current_setting('thela.p2');
  first record;
  again record;
  orders_before bigint;
  items_before bigint;
begin
  select * into first from public.create_order(key, 'kesari-oven',
    'Test Customer', '9876543210', 'test@example.com', '12 MG Road, Hubballi',
    jsonb_build_array(jsonb_build_object('slug', p1, 'quantity', 2),
                      jsonb_build_object('slug', p2, 'quantity', 1)));
  orders_before := (select count(*) from public.orders);
  items_before := (select count(*) from public.order_items);

  select * into again from public.create_order(key, 'kesari-oven',
    'Test Customer', '9876543210', 'test@example.com', '12 MG Road, Hubballi',
    jsonb_build_array(jsonb_build_object('slug', p2, 'quantity', 1),
                      jsonb_build_object('slug', p1, 'quantity', 2)));

  assert again.order_id = first.order_id, 'a repeat made a second order';
  assert again.view_token = first.view_token
     and again.total_paise = first.total_paise, 'a repeat changed the order';
  assert (select count(*) from public.orders) = orders_before,
    'a repeat added an order row';
  assert (select count(*) from public.order_items) = items_before,
    'a repeat added order lines';
end $$;

-- 5–7. The same key with a different request is refused, saving nothing:
-- another quantity, another address, another phone.
do $$
declare
  key uuid := current_setting('thela.key')::uuid;
  p1 text := current_setting('thela.p1');
  p2 text := current_setting('thela.p2');
  before bigint := (select count(*) from public.orders);
  cases text[][] := array[
    -- [phone, address, quantity of p1]
    ['9876543210', '12 MG Road, Hubballi', '3'],
    ['9876543210', '14 MG Road, Hubballi', '2'],
    ['9123456780', '12 MG Road, Hubballi', '2']
  ];
  c text[];
begin
  foreach c slice 1 in array cases loop
    begin
      perform public.create_order(key, 'kesari-oven', 'Test Customer',
        c[1], 'test@example.com', c[2],
        jsonb_build_array(
          jsonb_build_object('slug', p1, 'quantity', c[3]::int),
          jsonb_build_object('slug', p2, 'quantity', 1)));
      raise exception 'FAIL: a changed request reused the key: %', c;
    exception when raise_exception then
      assert sqlerrm = 'checkout_key_reused',
        format('expected checkout_key_reused, got %s', sqlerrm);
    end;
  end loop;
  assert (select count(*) from public.orders) = before,
    'a refused repeat left rows behind';
end $$;

-- 8. A repeat after a product in the (unpaid) order sold out is not given
-- the order back: the key counts as used, and the page's new try is then
-- told what sold out. Changed on 15 Dec 2026 (migration
-- 20261215110000_create_order_replay_rules; DECISIONS 2026-12-15): before,
-- the repeat got its order "because it was accepted before", and could be
-- paid for something the shop no longer had.
reset role;
update public.products set in_stock = false
  where slug = current_setting('thela.p1')
    and shop_id = current_setting('thela.shop')::uuid;
set local role service_role;
do $$
declare
  key uuid := current_setting('thela.key')::uuid;
  p1 text := current_setting('thela.p1');
  p2 text := current_setting('thela.p2');
  r record;
begin
  select * into r from public.create_order(key, 'kesari-oven',
    'Test Customer', '9876543210', 'test@example.com', '12 MG Road, Hubballi',
    jsonb_build_array(jsonb_build_object('slug', p1, 'quantity', 2),
                      jsonb_build_object('slug', p2, 'quantity', 1)));
  raise exception 'FAIL: an unpaid order with a sold-out product was given back';
exception when raise_exception then
  assert sqlerrm = 'checkout_key_reused',
    format('expected checkout_key_reused, got %s', sqlerrm);
end $$;

-- 9. A new key with the same request is a new order: keys are per
-- checkout, not per cart.
do $$
declare
  p2 text := current_setting('thela.p2');
  before bigint := (select count(*) from public.orders);
begin
  perform public.create_order(gen_random_uuid(), 'kesari-oven',
    'Test Customer', '9876543210', 'test@example.com', '12 MG Road, Hubballi',
    jsonb_build_array(jsonb_build_object('slug', p2, 'quantity', 1)));
  assert (select count(*) from public.orders) = before + 1,
    'a new key did not make a new order';
end $$;

reset role;

select 'all 9 checks passed' as result;

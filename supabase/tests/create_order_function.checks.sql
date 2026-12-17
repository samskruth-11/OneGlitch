-- Checks for migration 20261209085051_create_order_function (Step 27b).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.
-- Kept runnable against the live schema: since Step 28a create_order takes
-- a checkout key first (its own checks: checkout_key.checks.sql), so each
-- call here passes a fresh one. Since migration customer_email it also
-- takes an email after the phone.

-- 1. Only service_role may call it.
do $$
declare f regprocedure :=
  'public.create_order(uuid, text, text, text, text, text, jsonb)'::regprocedure;
begin
  assert not has_function_privilege('anon', f, 'execute'), 'anon can call it';
  assert not has_function_privilege('authenticated', f, 'execute'),
    'authenticated can call it';
  assert has_function_privilege('service_role', f, 'execute'),
    'service_role cannot call it';
end $$;

-- Test data, set up as the owner before switching roles: one sold-out
-- product, and the names of products to order handed over in settings.
select set_config('thela.p1', (select slug from public.products
  where shop_id = (select id from public.shops where slug = 'kesari-oven')
    and in_stock order by slug limit 1), true);
select set_config('thela.p2', (select slug from public.products
  where shop_id = (select id from public.shops where slug = 'kesari-oven')
    and in_stock order by slug offset 1 limit 1), true);
select set_config('thela.sold_out', (select slug from public.products
  where shop_id = (select id from public.shops where slug = 'kesari-oven')
    and in_stock order by slug offset 2 limit 1), true);
update public.products set in_stock = false
  where slug = current_setting('thela.sold_out')
    and shop_id = (select id from public.shops where slug = 'kesari-oven');
select set_config('thela.other_shop_product', (select slug from public.products
  where shop_id = (select id from public.shops where slug = 'tulasi-kirana')
  order by slug limit 1), true);

set local role service_role;

-- 2. A good order: total from the database's prices, lines and delivery saved.
do $$
declare
  p1 text := current_setting('thela.p1');
  p2 text := current_setting('thela.p2');
  expected bigint;
  r record;
begin
  select sum(price_paise * case when slug = p1 then 2 else 1 end)
    into expected
  from public.products
  where slug in (p1, p2)
    and shop_id = (select id from public.shops where slug = 'kesari-oven');

  select * into r from public.create_order(gen_random_uuid(),
    'kesari-oven', 'Test Customer', '9876543210', 'test@example.com',
    '12 MG Road, Hubballi',
    jsonb_build_array(
      jsonb_build_object('slug', p1, 'quantity', 2),
      jsonb_build_object('slug', p2, 'quantity', 1)));

  assert r.total_paise = expected, 'total is not from database prices';
  assert r.view_token ~ '^[0-9a-f]{32}$', 'no view token returned';
  assert (select count(*) from public.order_items where order_id = r.order_id)
    = 2, 'order lines missing';
  assert (select status from public.deliveries where order_id = r.order_id)
    = 'placed', 'delivery missing';
  assert (select bool_and(product_name ? 'en') from public.order_items
          where order_id = r.order_id), 'product names not copied';
end $$;

-- 3–8. Refusals, each leaving no order behind.
do $$
declare
  p1 text := current_setting('thela.p1');
  before bigint := (select count(*) from public.orders);
  procedure_cases text[][] := array[
    -- [expected message, shop, phone, address, lines]
    ['unknown_shop', 'no-such-shop', '9876543210', '12 MG Road, Hubballi',
     format('[{"slug":"%s","quantity":1}]', p1)],
    ['empty_cart', 'kesari-oven', '9876543210', '12 MG Road, Hubballi', '[]'],
    ['unknown_product', 'kesari-oven', '9876543210', '12 MG Road, Hubballi',
     format('[{"slug":"%s","quantity":1}]',
            current_setting('thela.other_shop_product'))],
    ['sold_out', 'kesari-oven', '9876543210', '12 MG Road, Hubballi',
     format('[{"slug":"%s","quantity":1}]', current_setting('thela.sold_out'))],
    -- The order and its lines are fine; the address fails last, so this
    -- shows the whole call is undone, not just the failing insert.
    ['check', 'kesari-oven', '9876543210', 'short',
     format('[{"slug":"%s","quantity":1}]', p1)],
    ['check', 'kesari-oven', '9876543210', '12 MG Road, Hubballi',
     format('[{"slug":"%s","quantity":21}]', p1)]
  ];
  c text[];
begin
  foreach c slice 1 in array procedure_cases loop
    begin
      perform public.create_order(gen_random_uuid(), c[2], 'Test Customer',
        c[3], 'test@example.com', c[4], c[5]::jsonb);
      raise exception 'FAIL: % was accepted', c[1];
    exception
      when check_violation then
        assert c[1] = 'check', format('expected %s, got a CHECK error', c[1]);
      when raise_exception then
        assert sqlerrm = c[1], format('expected %s, got %s', c[1], sqlerrm);
    end;
  end loop;
  assert (select count(*) from public.orders) = before,
    'a refused order left rows behind';
end $$;

reset role;

select 'all 8 checks passed' as result;

-- Checks for migration 20261209082133_create_orders (Step 26).
-- No local database, so this runs on the hosted one inside a transaction that
-- is always rolled back: begin; <the migration, if not applied yet>; this
-- file; rollback;. Each check raises an error when it fails, which aborts the
-- rest, so reaching the last line means every check passed.
-- Kept runnable against the live schema: since Step 28a every order needs a
-- checkout_key, so the test orders get a random one.

-- 1. RLS is on for all five tables.
do $$
begin
  assert (
    select count(*) from pg_class
    where relnamespace = 'public'::regnamespace and relrowsecurity
      and relname in ('orders', 'order_items', 'payments', 'deliveries',
                      'webhook_events')
  ) = 5, 'RLS is off on an order table';
end $$;

-- 2. The API roles have no privilege of any kind on them.
do $$
declare t text; r text; p text;
begin
  foreach t in array array['orders', 'order_items', 'payments', 'deliveries',
                           'webhook_events'] loop
    foreach r in array array['anon', 'authenticated'] loop
      foreach p in array array['select', 'insert', 'update', 'delete',
                               'truncate', 'references', 'trigger'] loop
        assert not has_table_privilege(r, 'public.' || t, p),
          format('%s has %s on %s', r, p, t);
      end loop;
    end loop;
  end loop;
end $$;

-- 3. service_role has exactly what checkout and the webhook need.
do $$
begin
  assert has_table_privilege('service_role', 'public.orders', 'select, insert');
  assert not has_table_privilege('service_role', 'public.orders', 'update');
  assert not has_table_privilege('service_role', 'public.orders', 'delete');
  assert not has_table_privilege('service_role', 'public.order_items', 'update');
  assert has_table_privilege('service_role', 'public.payments', 'update');
  assert has_table_privilege('service_role', 'public.deliveries', 'update');
  assert not has_table_privilege('service_role', 'public.deliveries', 'delete');
  assert not has_table_privilege('service_role', 'public.webhook_events', 'update');
  assert not has_table_privilege('service_role', 'public.payments', 'truncate');
end $$;

-- 4–11. Data rules, on one test order in a seeded shop.
do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  other_shop uuid := (select id from public.shops where slug = 'tulasi-kirana');
  product uuid := (select id from public.products where shop_id = shop limit 1);
  o public.orders;
  o2 public.orders;
begin
  insert into public.orders (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), shop,'Test Customer', '9876543210', 8000)
  returning * into o;

  -- 4. A random 32-character view token by default.
  assert o.view_token ~ '^[0-9a-f]{32}$', 'bad default view_token';

  -- 5. Bad phone numbers and a zero total are refused.
  begin
    insert into public.orders (checkout_key, shop_id, customer_name, customer_phone, total_paise)
    values (gen_random_uuid(), shop,'X', '+919876543210', 100);
    raise exception 'FAIL: phone with +91 accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.orders (checkout_key, shop_id, customer_name, customer_phone, total_paise)
    values (gen_random_uuid(), shop,'X', '9876543210', 0);
    raise exception 'FAIL: zero total accepted';
  exception when check_violation then null;
  end;

  -- 6. A delivery must name the order's own shop.
  begin
    insert into public.deliveries (order_id, shop_id, address)
    values (o.id, other_shop, '12 MG Road, Hubballi');
    raise exception 'FAIL: delivery with another shop accepted';
  exception when foreign_key_violation then null;
  end;
  insert into public.deliveries (order_id, shop_id, address)
  values (o.id, shop, '12 MG Road, Hubballi');
  assert (select status from public.deliveries where order_id = o.id) = 'placed';

  -- 7. Quantities stay within the cart's limit.
  begin
    insert into public.order_items
      (order_id, product_id, product_name, qty, unit_price_paise)
    values (o.id, product, '{"en": "Test"}', 21, 4000);
    raise exception 'FAIL: qty 21 accepted';
  exception when check_violation then null;
  end;
  insert into public.order_items
    (order_id, product_id, product_name, qty, unit_price_paise)
  values (o.id, product, '{"en": "Test"}', 2, 4000);

  -- 8. "paid" needs a Razorpay payment id; a payment id is used once.
  begin
    insert into public.payments (order_id, razorpay_order_id, status, amount_paise)
    values (o.id, 'order_Test1', 'paid', 8000);
    raise exception 'FAIL: paid without a payment id accepted';
  exception when check_violation then null;
  end;
  -- A paid row also needs its paid time (since 20261224101000_order_paid_at).
  insert into public.payments
    (order_id, razorpay_order_id, razorpay_payment_id, status, amount_paise,
     paid_at)
  values (o.id, 'order_Test1', 'pay_Test1', 'paid', 8000, now());
  -- Another order, so only the payment id can clash (since Step 28b an
  -- order has one payments row, which would clash too).
  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), shop, 'Test Customer', '9876543210', 8000)
  returning * into o2;
  begin
    insert into public.payments
      (order_id, razorpay_order_id, razorpay_payment_id, amount_paise)
    values (o2.id, 'order_Test2', 'pay_Test1', 8000);
    raise exception 'FAIL: payment id reused';
  exception when unique_violation then null;
  end;

  -- 9. A webhook event is recorded once.
  insert into public.webhook_events (event_id, type)
  values ('evt_Test1', 'payment.captured');
  begin
    insert into public.webhook_events (event_id, type)
    values ('evt_Test1', 'payment.captured');
    raise exception 'FAIL: webhook event recorded twice';
  exception when unique_violation then null;
  end;

  -- 10. A shop with orders can't be deleted.
  begin
    delete from public.shops where id = shop;
    raise exception 'FAIL: shop with orders deleted';
  exception when foreign_key_violation then null;
  end;

  -- 11. Deleting a product keeps the order line, with its copied name.
  delete from public.products where id = product;
  assert (select product_id is null and product_name ->> 'en' = 'Test'
          from public.order_items where order_id = o.id), 'order line lost';
end $$;

-- 12. The API roles are refused outright, before RLS is even asked.
set local role anon;
do $$
begin
  perform 1 from public.orders;
  raise exception 'FAIL: anon could read orders';
exception when insufficient_privilege then null;
end $$;
reset role;

set local role authenticated;
do $$
begin
  insert into public.webhook_events (event_id, type) values ('evt_X', 'x');
  raise exception 'FAIL: authenticated could insert a webhook event';
exception when insufficient_privilege then null;
end $$;
reset role;

-- 13. service_role can create an order but not delete one. It has no grant
-- on shops, so the shop's id is looked up first and handed over in a setting.
select set_config('thela.check_shop',
  (select id::text from public.shops where slug = 'mallige-flowers'), true);
set local role service_role;
do $$
declare
  new_id uuid;
begin
  insert into public.orders (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values (gen_random_uuid(), current_setting('thela.check_shop')::uuid,
          'Test Customer', '9876543210', 100)
  returning id into new_id;
  begin
    delete from public.orders where id = new_id;
    raise exception 'FAIL: service_role deleted an order';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'all 13 checks passed' as result;

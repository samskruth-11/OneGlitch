-- Checks for migration 20261211071930_customer_email (receipts by email).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.

-- 1. The column takes a plausible address, or null (orders from before),
-- and nothing else.
do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  bad text[] := array[
    'not-an-email', 'asha rao@example.com', 'asha@example', '@example.com',
    repeat('a', 250) || '@x.in'
  ];
  b text;
begin
  foreach b in array bad loop
    begin
      insert into public.orders
        (checkout_key, shop_id, customer_name, customer_phone,
         customer_email, total_paise)
      values (gen_random_uuid(), shop, 'Test Customer', '9876543210', b, 100);
      raise exception 'FAIL: % was accepted', left(b, 30);
    exception when check_violation then null;
    end;
  end loop;
  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, customer_email,
     total_paise)
  values
    (gen_random_uuid(), shop, 'Test Customer', '9876543210',
     'asha@example.com', 100),
    (gen_random_uuid(), shop, 'Test Customer', '9876543210', null, 100);
end $$;

-- 2. Only service_role may call the new create_order. (The one without an
-- email stays until the app code that sends one is live; a later migration
-- drops it.)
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

-- Test data, set up as the owner before switching roles: one in-stock
-- product of one shop, and a checkout key.
select set_config('thela.p1', (select slug from public.products
  where shop_id = (select id from public.shops where slug = 'kesari-oven')
    and in_stock order by slug limit 1), true);
select set_config('thela.key', gen_random_uuid()::text, true);

set local role service_role;

-- 3. create_order saves the email with the order.
do $$
declare
  r record;
begin
  select * into r from public.create_order(
    current_setting('thela.key')::uuid, 'kesari-oven', 'Test Customer',
    '9876543210', 'asha@example.com', '12 MG Road, Hubballi',
    jsonb_build_array(
      jsonb_build_object('slug', current_setting('thela.p1'), 'quantity', 1)));
  assert (select customer_email from public.orders where id = r.order_id)
    = 'asha@example.com', 'the email was not saved';
end $$;

-- 4. Without an email, nothing is saved.
do $$
declare
  before bigint := (select count(*) from public.orders);
begin
  perform public.create_order(gen_random_uuid(), 'kesari-oven',
    'Test Customer', '9876543210', null, '12 MG Road, Hubballi',
    jsonb_build_array(
      jsonb_build_object('slug', current_setting('thela.p1'), 'quantity', 1)));
  raise exception 'FAIL: an order without an email was saved';
exception when raise_exception then
  assert sqlerrm = 'missing_email',
    format('expected missing_email, got %s', sqlerrm);
  assert (select count(*) from public.orders) = before,
    'a refused order left rows behind';
end $$;

-- 5. The same key with another email isn't the same request.
do $$
begin
  perform public.create_order(current_setting('thela.key')::uuid,
    'kesari-oven', 'Test Customer', '9876543210', 'someone@example.com',
    '12 MG Road, Hubballi',
    jsonb_build_array(
      jsonb_build_object('slug', current_setting('thela.p1'), 'quantity', 1)));
  raise exception 'FAIL: another email reused the key';
exception when raise_exception then
  assert sqlerrm = 'checkout_key_reused',
    format('expected checkout_key_reused, got %s', sqlerrm);
end $$;

reset role;

select 'all 5 checks passed' as result;

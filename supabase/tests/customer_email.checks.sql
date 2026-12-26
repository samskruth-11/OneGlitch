-- Checks for migration 20261211071930_customer_email (receipts by email).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.
-- Since migration 20261225100000_drop_create_order only the column's rule
-- is checked here; saving the email and refusing an order without one are
-- checked on place_order (drop_create_order.checks.sql).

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

select 'all 1 checks passed' as result;

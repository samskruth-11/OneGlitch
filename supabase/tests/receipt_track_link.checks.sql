-- Checks for migration 20261212053000_receipt_track_link. Run inside a
-- transaction that is always rolled back (see create_orders.checks.sql).

-- 1. Still only service_role may call receipt_for (create or replace keeps
--    the grants; this proves it).
do $$
begin
  assert not has_function_privilege('anon', 'public.receipt_for(text)', 'execute'),
    'anon can call receipt_for';
  assert has_function_privilege('service_role', 'public.receipt_for(text)', 'execute'),
    'service_role cannot call receipt_for';
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- 2. A paid order's receipt links to its status page.
do $$
declare
  o uuid;
  r jsonb;
begin
  insert into public.orders (checkout_key, shop_id, customer_name,
    customer_phone, customer_email, total_paise)
  values (gen_random_uuid(), current_setting('thela.shop')::uuid,
          'Test Customer', '9876543210', 'test@example.com', 4000)
  returning id into o;
  insert into public.order_items (order_id, product_name, qty, unit_price_paise)
  values (o, '{"en": "Milk bread"}', 1, 4000);
  insert into public.deliveries (order_id, shop_id, address)
  values (o, current_setting('thela.shop')::uuid, '12 Test Road, Hubli 580020');
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckT', 4000);
  perform public.record_razorpay_event('evt_CheckT1', 'payment.captured',
    'order_CheckT', 'pay_CheckT1', 4000);

  r := public.receipt_for('order_CheckT');
  assert r ->> 'orderPath' = '/store/kesari-oven/order/'
    || (select view_token from public.orders where id = o),
    format('wrong orderPath: %s', r ->> 'orderPath');
end $$;

reset role;

select 'all 2 checks passed' as result;

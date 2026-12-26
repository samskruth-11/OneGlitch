-- Checks for migration 20261224211000_place_order_skip_paid. Run on the
-- hosted database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails.
--
-- The race it closes needs two connections (a capture committing between
-- rule 2's query and its lock), which one rolled-back transaction can't
-- stage. So: (1) the guard is in the live function, and (2) a paid order of
-- another cart for the same phone is left open by a new order, as before.

set local role service_role;

-- 1. Rule 2 skips an order checkout_flight calls paid.
do $$
begin
  assert pg_get_functiondef(
           'public.place_order(uuid, text, text, text, text, text, jsonb, uuid[])'
             ::regprocedure)
         ~ 'v_flight = ''paid'' then\s+continue;',
    'place_order''s rule 2 does not skip a paid order';
end $$;

-- 2. Another cart's paid order for the phone stays open; a new order is
-- placed for this cart.
do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  product uuid := (select id from public.products
                   where shop_id = shop and in_stock limit 1);
  paid_order uuid;
  r record;
begin
  insert into public.orders (checkout_key, cart_key, shop_id, customer_name,
    customer_phone, customer_email, total_paise)
  values (gen_random_uuid(), gen_random_uuid(), shop, 'Skip Check',
          '9000905002', 'skip@example.com', 4000)
  returning id into paid_order;
  insert into public.order_items (order_id, product_name, qty,
    unit_price_paise)
  values (paid_order, '{"en": "Milk bread"}', 1, 4000);
  insert into public.deliveries (order_id, shop_id, address)
  values (paid_order, shop, '12 Test Road, Hubli 580020');
  insert into public.payments (order_id, razorpay_order_id, amount_paise,
    status, razorpay_payment_id, paid_at)
  values (paid_order, 'order_CheckSkip1', 4000, 'paid', 'pay_CheckSkip1',
          now());

  select * into r from public.place_order(gen_random_uuid(), 'kesari-oven',
    'Skip Check', '9000905002', 'skip@example.com',
    '12 Test Road, Hubli 580020',
    jsonb_build_array(jsonb_build_object('product_id', product,
                                         'quantity', 1)));
  assert r.outcome = 'placed', 'no new order was placed: ' || r.outcome;
  assert (select closed_at is null from public.orders where id = paid_order),
    'the other cart''s paid order was closed';
end $$;

reset role;

select 'all 2 checks passed' as result;

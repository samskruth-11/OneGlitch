-- Checks for migration 20261224212000_refund_reason. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails.

set local role service_role;

-- Three orders: K paid (the shop will cancel it), L closed and unpaid (a
-- capture will land on it), M unpaid and open.
do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  o uuid;
  t record;
begin
  for t in select * from (values ('K'), ('L'), ('M')) v(k)
  loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), shop, 'Reason Check', '9000905003',
            'reason-' || lower(t.k) || '@example.com', 4000)
    returning id into o;
    insert into public.order_items (order_id, product_name, qty,
      unit_price_paise)
    values (o, '{"en": "Milk bread"}', 1, 4000);
    insert into public.deliveries (order_id, shop_id, address)
    values (o, shop, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_CheckRr' || t.k, 4000);
    perform set_config('thela.rr' || t.k, o::text, true);
  end loop;
  update public.orders set closed_at = now()
  where id = current_setting('thela.rrL')::uuid;
end $$;

-- 1. A shop's cancel of a paid order: reason 'cancelled' everywhere.
do $$
declare v_token text;
begin
  assert public.record_razorpay_event('evt_CheckRrK1', 'payment.captured',
    'order_CheckRrK', 'pay_CheckRrK1', 4000) = 'paid', 'K was not paid';
  update public.deliveries set status = 'cancelled'
  where order_id = current_setting('thela.rrK')::uuid;
  assert (select refund_reason = 'cancelled' and refunded_at is not null
          from public.payments where razorpay_order_id = 'order_CheckRrK'),
    'a cancel did not record the reason cancelled';
  select view_token into v_token from public.orders
  where id = current_setting('thela.rrK')::uuid;
  assert public.order_status(v_token) ->> 'refund' = 'cancelled',
    'the order page does not say the refund was a cancel';
  assert (select payload ->> 'reason' from public.email_outbox
          where order_id = current_setting('thela.rrK')::uuid
            and kind = 'refund') = 'cancelled',
    'the refund email does not say cancelled';
end $$;

-- 2. A capture on a replaced checkout: reason 'replaced' everywhere.
do $$
declare v_token text;
begin
  assert public.record_razorpay_event('evt_CheckRrL1', 'payment.captured',
    'order_CheckRrL', 'pay_CheckRrL1', 4000) = 'paid_after_close',
    'L was not answered paid_after_close';
  assert (select refund_reason = 'replaced'
          from public.payments where razorpay_order_id = 'order_CheckRrL'),
    'a replaced checkout did not record the reason replaced';
  select view_token into v_token from public.orders
  where id = current_setting('thela.rrL')::uuid;
  assert public.order_status(v_token) ->> 'refund' = 'replaced',
    'the order page does not say the checkout was replaced';
end $$;

-- 3. Not refunded: no reason, and the page says so with null.
do $$
declare v_token text;
begin
  select view_token into v_token from public.orders
  where id = current_setting('thela.rrM')::uuid;
  assert public.order_status(v_token) ? 'refund'
         and public.order_status(v_token) -> 'refund' = 'null'::jsonb,
    'an unrefunded order does not carry refund: null';
end $$;

-- 4. refunded_at and refund_reason only together.
do $$
begin
  begin
    update public.payments set refund_reason = null
    where razorpay_order_id = 'order_CheckRrK';
    raise exception 'a refund without a reason was accepted';
  exception when check_violation then null;
  end;
end $$;

-- 5. Shop members may read the reason.
do $$
begin
  assert has_column_privilege('authenticated', 'public.payments',
                              'refund_reason', 'select'),
    'members cannot read refund_reason';
end $$;

reset role;

select 'all 5 checks passed' as result;

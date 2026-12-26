-- Checks for migration 20261224104000_refund_email. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed. Own user (…903001), own
-- orders, and counts only for those orders.

-- 1. Nobody calls the trigger function; members can see refunded_at.
do $$
begin
  assert not has_function_privilege('authenticated',
    'public.refund_cancelled_order()', 'execute'), 'members can call it';
  assert not has_function_privilege('service_role',
    'public.refund_cancelled_order()', 'execute'), 'service_role can call it';
  assert has_column_privilege('authenticated', 'public.payments',
    'refunded_at', 'select'), 'members cannot read refunded_at';
  assert not has_column_privilege('authenticated', 'public.payments',
    'refunded_at', 'update'), 'members can write refunded_at';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000903001', 'refund-owner@example.com');
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-0000-0000-000000903001' from public.shops
where slug = 'kesari-oven';

set local role service_role;

-- Three orders: A paid with an email, B never paid, C paid without an email.
do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  o uuid;
  t record;
begin
  for t in select * from (values ('A', 'refund-a@example.com'),
                                 ('B', 'refund-b@example.com'),
                                 ('C', null)) v(k, email)
  loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), shop, 'Refund Check', '9000903001', t.email,
            9000)
    returning id into o;
    insert into public.order_items (order_id, product_name, qty,
      unit_price_paise)
    values (o, '{"en": "Toor dal"}', 1, 5000),
           (o, '{"en": "Milk bread"}', 1, 4000);
    insert into public.deliveries (order_id, shop_id, address)
    values (o, shop, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_CheckRf' || t.k, 9000);
    perform set_config('thela.rf' || t.k, o::text, true);
  end loop;
  perform public.record_razorpay_event('evt_CheckRfA', 'payment.captured',
    'order_CheckRfA', 'pay_CheckRfA', 9000);
  perform public.record_razorpay_event('evt_CheckRfC', 'payment.captured',
    'order_CheckRfC', 'pay_CheckRfC', 9000);
end $$;

-- 2. A refund can't be recorded on a payment that isn't paid. The reason is
-- set too, so only payments_refund_only_when_paid can refuse it (since
-- 20261224212000_refund_reason a refund without a reason fails anyway).
do $$
begin
  begin
    update public.payments set refunded_at = now(), refund_reason = 'cancelled'
    where razorpay_order_id = 'order_CheckRfB';
    raise exception 'FAIL: a refund on an unpaid payment';
  exception when check_violation then null;
  end;
end $$;

-- The shop's owner cancels A, B and C from the board.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-000000903001", "role": "authenticated"}',
  true);
update public.deliveries set status = 'cancelled'
where order_id in (current_setting('thela.rfA')::uuid,
                   current_setting('thela.rfB')::uuid,
                   current_setting('thela.rfC')::uuid);
set local role service_role;

-- 3–5. The paid order is refunded and its email queued; the unpaid one
-- gets nothing; the paid one without an email is refunded, no email.
do $$
begin
  assert (select refunded_at from public.payments
          where razorpay_order_id = 'order_CheckRfA') = now(),
    'cancelling a paid order did not record the refund';
  assert (select count(*) from public.email_outbox
          where order_id = current_setting('thela.rfA')::uuid
            and kind = 'refund' and status = 'pending') = 1,
    'cancelling a paid order did not queue one refund email';

  -- 4.
  assert (select refunded_at from public.payments
          where razorpay_order_id = 'order_CheckRfB') is null,
    'an unpaid order was refunded';
  assert not exists (select 1 from public.email_outbox
                     where order_id = current_setting('thela.rfB')::uuid),
    'an unpaid order got an email';

  -- 5.
  assert (select refunded_at from public.payments
          where razorpay_order_id = 'order_CheckRfC') is not null,
    'a paid order without an email was not refunded';
  assert not exists (select 1 from public.email_outbox
                     where order_id = current_setting('thela.rfC')::uuid
                       and kind = 'refund'),
    'a refund email was queued with no address';
end $$;

-- 6. The refund email has what the email shows.
do $$
declare r jsonb :=
  public.email_payload('refund', current_setting('thela.rfA')::uuid);
begin
  assert r ->> 'to' = 'refund-a@example.com', 'wrong recipient';
  assert r -> 'shop' ->> 'name' is not null, 'no shop name';
  assert r ->> 'razorpayPaymentId' = 'pay_CheckRfA', 'wrong payment id';
  assert (r ->> 'refundedAt')::timestamptz = now(), 'wrong refund time';
  assert (r ->> 'refundedPaise')::int = 9000, 'wrong amount';
  assert r -> 'customer' ->> 'name' = 'Refund Check', 'wrong name';
  assert r -> 'customer' -> 'address' is null, 'the refund carries the address';
  assert r ->> 'orderPath' like '/store/kesari-oven/order/%', 'no orderPath';
  assert r -> 'lines' = '[
    {"name": "Milk bread", "quantity": 1, "unitPricePaise": 4000},
    {"name": "Toor dal", "quantity": 1, "unitPricePaise": 5000}
  ]'::jsonb, format('wrong lines: %s', r -> 'lines');
  -- The receipt is still built as before.
  assert public.email_payload('receipt', current_setting('thela.rfA')::uuid)
    ->> 'totalPaise' = '9000', 'the receipt changed';
  assert public.email_payload('refund', current_setting('thela.rfB')::uuid)
    is null, 'a refund email for an unpaid order';
end $$;

-- 7. Once per order: cancelling again changes nothing.
do $$
declare before timestamptz := (select refunded_at from public.payments
                               where razorpay_order_id = 'order_CheckRfA');
begin
  update public.deliveries set status = 'cancelled'
  where order_id = current_setting('thela.rfA')::uuid;
  assert (select count(*) from public.email_outbox
          where order_id = current_setting('thela.rfA')::uuid
            and kind = 'refund') = 1, 'a second refund email was queued';
  assert (select refunded_at from public.payments
          where razorpay_order_id = 'order_CheckRfA') = before,
    'cancelling again moved the refund time';
end $$;

reset role;

select 'all 7 checks passed' as result;

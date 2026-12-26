-- Checks for migration 20261224191000_paid_after_cancel. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed. Own orders, and counts
-- only for those orders.

set local role service_role;

-- Three unpaid orders: X with an email and Y without are cancelled by the
-- shop; Z is not.
do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  o uuid;
  t record;
begin
  for t in select * from (values ('X', 'cancel-x@example.com'),
                                 ('Y', null),
                                 ('Z', 'cancel-z@example.com')) v(k, email)
  loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), shop, 'Cancel Check', '9000903002', t.email,
            4000)
    returning id into o;
    insert into public.order_items (order_id, product_name, qty,
      unit_price_paise)
    values (o, '{"en": "Milk bread"}', 1, 4000);
    insert into public.deliveries (order_id, shop_id, address)
    values (o, shop, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_CheckPc' || t.k, 4000);
    perform set_config('thela.pc' || t.k, o::text, true);
  end loop;
  update public.deliveries set status = 'cancelled'
  where order_id in (current_setting('thela.pcX')::uuid,
                     current_setting('thela.pcY')::uuid);
end $$;

-- 1–3. A capture on a cancelled order: paid and refunded at once, kept for
-- review, the refund email queued and no receipt.
do $$
begin
  assert public.record_razorpay_event('evt_CheckPcX1', 'payment.captured',
    'order_CheckPcX', 'pay_CheckPcX1', 4000) = 'paid_after_cancel',
    'a capture on a cancelled order was not answered paid_after_cancel';
  assert (select status = 'paid' and paid_at is not null
                 and refunded_at = now()
          from public.payments where razorpay_order_id = 'order_CheckPcX'),
    'the payment is not paid and refunded';

  -- 2.
  assert (select count(*) from public.unmatched_payment_events
          where razorpay_payment_id = 'pay_CheckPcX1'
            and reason = 'paid_after_cancel'
            and payment_id = (select id from public.payments
                              where razorpay_order_id = 'order_CheckPcX')) = 1,
    'the capture was not kept for review';

  -- 3.
  assert (select count(*) from public.email_outbox
          where order_id = current_setting('thela.pcX')::uuid
            and kind = 'refund' and status = 'pending') = 1,
    'no refund email was queued';
  assert not exists (select 1 from public.email_outbox
                     where order_id = current_setting('thela.pcX')::uuid
                       and kind = 'receipt'), 'a receipt was queued';
  assert public.email_payload('refund', current_setting('thela.pcX')::uuid)
    ->> 'to' = 'cancel-x@example.com', 'the refund email cannot be built';
end $$;

-- 4. Once: a redelivery and the same capture under a new event id add
-- nothing and keep the refund time.
do $$
declare before timestamptz := (select refunded_at from public.payments
                               where razorpay_order_id = 'order_CheckPcX');
begin
  assert public.record_razorpay_event('evt_CheckPcX1', 'payment.captured',
    'order_CheckPcX', 'pay_CheckPcX1', 4000) = 'duplicate',
    'a redelivery was not a duplicate';
  assert public.record_razorpay_event('evt_CheckPcX2', 'payment.captured',
    'order_CheckPcX', 'pay_CheckPcX1', 4000) = 'paid',
    'the same capture again was not answered paid';
  assert (select count(*) from public.unmatched_payment_events
          where razorpay_payment_id = 'pay_CheckPcX1') = 1,
    'a second review row';
  assert (select count(*) from public.email_outbox
          where order_id = current_setting('thela.pcX')::uuid) = 1,
    'a second email was queued';
  assert (select refunded_at from public.payments
          where razorpay_order_id = 'order_CheckPcX') = before,
    'the refund time moved';
end $$;

-- 5. Without an email: refunded and kept for review, nothing queued.
do $$
begin
  assert public.record_razorpay_event('evt_CheckPcY1', 'payment.captured',
    'order_CheckPcY', 'pay_CheckPcY1', 4000) = 'paid_after_cancel',
    'the order without an email was not answered paid_after_cancel';
  assert (select refunded_at is not null from public.payments
          where razorpay_order_id = 'order_CheckPcY'), 'not refunded';
  assert exists (select 1 from public.unmatched_payment_events
                 where razorpay_payment_id = 'pay_CheckPcY1'), 'not kept';
  assert not exists (select 1 from public.email_outbox
                     where order_id = current_setting('thela.pcY')::uuid),
    'an email was queued with no address';
end $$;

-- 6. An order that wasn't cancelled is paid as before: receipt, no refund.
do $$
begin
  assert public.record_razorpay_event('evt_CheckPcZ1', 'payment.captured',
    'order_CheckPcZ', 'pay_CheckPcZ1', 4000) = 'paid',
    'a normal capture was not answered paid';
  assert (select refunded_at is null from public.payments
          where razorpay_order_id = 'order_CheckPcZ'), 'a normal order refunded';
  assert (select kind from public.email_outbox
          where order_id = current_setting('thela.pcZ')::uuid) = 'receipt',
    'a normal order did not queue its receipt';
  assert not exists (select 1 from public.unmatched_payment_events
                     where razorpay_payment_id = 'pay_CheckPcZ1'),
    'a normal capture was kept for review';
end $$;

reset role;

select 'all 6 checks passed' as result;

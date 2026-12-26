-- Checks for migration 20261224210000_paid_after_close. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed. Own orders, and counts
-- only for those orders.

set local role service_role;

-- Five unpaid orders: A (with an email) and B (without) are closed, as
-- place_order closes a replaced checkout; C stays open; D is closed and
-- cancelled by the shop; E stays open, for the race with closing.
do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  o uuid;
  t record;
begin
  for t in select * from (values ('A', 'close-a@example.com', true),
                                 ('B', null, true),
                                 ('C', 'close-c@example.com', false),
                                 ('D', 'close-d@example.com', true),
                                 ('E', 'close-e@example.com', false))
                           v(k, email, closed)
  loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), shop, 'Close Check', '9000905001', t.email,
            4000)
    returning id into o;
    insert into public.order_items (order_id, product_name, qty,
      unit_price_paise)
    values (o, '{"en": "Milk bread"}', 1, 4000);
    insert into public.deliveries (order_id, shop_id, address)
    values (o, shop, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_CheckPcl' || t.k, 4000);
    if t.closed then
      update public.orders set closed_at = now() where id = o;
    end if;
    perform set_config('thela.pcl' || t.k, o::text, true);
  end loop;
  update public.deliveries set status = 'cancelled'
  where order_id = current_setting('thela.pclD')::uuid;
end $$;

-- 1–3. A capture on a closed order: cancelled, paid and refunded at once,
-- kept for review, the refund email queued (saying why) and no receipt.
do $$
begin
  assert public.record_razorpay_event('evt_CheckPclA1', 'payment.captured',
    'order_CheckPclA', 'pay_CheckPclA1', 4000) = 'paid_after_close',
    'a capture on a closed order was not answered paid_after_close';
  assert (select status = 'paid' and paid_at is not null
                 and refunded_at = now()
          from public.payments where razorpay_order_id = 'order_CheckPclA'),
    'the payment is not paid and refunded';
  assert (select status = 'cancelled' from public.deliveries
          where order_id = current_setting('thela.pclA')::uuid),
    'the closed order was not cancelled, so the board would show it to pack';

  -- 2.
  assert (select count(*) from public.unmatched_payment_events
          where razorpay_payment_id = 'pay_CheckPclA1'
            and reason = 'paid_after_close'
            and payment_id = (select id from public.payments
                              where razorpay_order_id = 'order_CheckPclA')) = 1,
    'the capture was not kept for review';

  -- 3.
  assert (select count(*) from public.email_outbox
          where order_id = current_setting('thela.pclA')::uuid
            and kind = 'refund' and status = 'pending'
            and payload ->> 'reason' = 'replaced'
            and payload ->> 'to' = 'close-a@example.com') = 1,
    'no refund email saying "replaced" was queued';
  assert (select count(*) from public.email_outbox
          where order_id = current_setting('thela.pclA')::uuid) = 1,
    'more than the one refund email was queued';
end $$;

-- 4. Once: a redelivery and the same capture under a new event id add
-- nothing and keep the refund time.
do $$
declare before timestamptz := (select refunded_at from public.payments
                               where razorpay_order_id = 'order_CheckPclA');
begin
  assert public.record_razorpay_event('evt_CheckPclA1', 'payment.captured',
    'order_CheckPclA', 'pay_CheckPclA1', 4000) = 'duplicate',
    'a redelivery was not a duplicate';
  assert public.record_razorpay_event('evt_CheckPclA2', 'payment.captured',
    'order_CheckPclA', 'pay_CheckPclA1', 4000) = 'paid',
    'the same capture again was not answered paid';
  assert (select count(*) from public.unmatched_payment_events
          where razorpay_payment_id = 'pay_CheckPclA1') = 1,
    'a second review row';
  assert (select count(*) from public.email_outbox
          where order_id = current_setting('thela.pclA')::uuid) = 1,
    'a second email was queued';
  assert (select refunded_at from public.payments
          where razorpay_order_id = 'order_CheckPclA') = before,
    'the refund time moved';
end $$;

-- 5. Without an email: refunded, cancelled and kept for review, nothing
-- queued. An open order is paid as before: receipt, no refund, still
-- placed.
do $$
begin
  assert public.record_razorpay_event('evt_CheckPclB1', 'payment.captured',
    'order_CheckPclB', 'pay_CheckPclB1', 4000) = 'paid_after_close',
    'the closed order without an email was not answered paid_after_close';
  assert (select refunded_at is not null from public.payments
          where razorpay_order_id = 'order_CheckPclB'), 'not refunded';
  assert exists (select 1 from public.unmatched_payment_events
                 where razorpay_payment_id = 'pay_CheckPclB1'), 'not kept';
  assert not exists (select 1 from public.email_outbox
                     where order_id = current_setting('thela.pclB')::uuid),
    'an email was queued with no address';

  assert public.record_razorpay_event('evt_CheckPclC1', 'payment.captured',
    'order_CheckPclC', 'pay_CheckPclC1', 4000) = 'paid',
    'a capture on an open order was not answered paid';
  assert (select refunded_at is null from public.payments
          where razorpay_order_id = 'order_CheckPclC'), 'an open order refunded';
  assert (select status = 'placed' from public.deliveries
          where order_id = current_setting('thela.pclC')::uuid),
    'an open order was cancelled';
  assert (select kind from public.email_outbox
          where order_id = current_setting('thela.pclC')::uuid) = 'receipt',
    'an open order did not queue its receipt';
  assert not exists (select 1 from public.unmatched_payment_events
                     where razorpay_payment_id = 'pay_CheckPclC1'),
    'a capture on an open order was kept for review';
end $$;

-- 6. Closed and cancelled: the cancel's answer, and the email says
-- cancelled.
do $$
begin
  assert public.record_razorpay_event('evt_CheckPclD1', 'payment.captured',
    'order_CheckPclD', 'pay_CheckPclD1', 4000) = 'paid_after_cancel',
    'a closed, cancelled order was not answered paid_after_cancel';
  assert (select payload ->> 'reason' from public.email_outbox
          where order_id = current_setting('thela.pclD')::uuid
            and kind = 'refund') = 'cancelled',
    'the refund email for a cancel does not say cancelled';
end $$;

-- 7. Paid before closing: closing finds it paid and leaves it open.
do $$
begin
  assert public.record_razorpay_event('evt_CheckPclE1', 'payment.captured',
    'order_CheckPclE', 'pay_CheckPclE1', 4000) = 'paid',
    'a capture on an open order was not answered paid';
  assert public.close_checkout(current_setting('thela.pclE')::uuid) = false,
    'close_checkout closed a paid order';
  assert (select closed_at is null from public.orders
          where id = current_setting('thela.pclE')::uuid),
    'the paid order was closed';
end $$;

reset role;

select 'all 7 checks passed' as result;

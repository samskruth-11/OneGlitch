-- A payment captured after its order was cancelled is refunded, not taken.
--
-- Before: a shop could cancel an unpaid order while the shopper's payment
-- was still going through (an open Razorpay window, a slow UPI approval).
-- The capture then arrived, record_razorpay_event marked the payment paid
-- and queued a receipt: a cancelled order with the shopper's money, a
-- receipt saying it was paid, no refund and nothing for a person to see.
--
-- Now record_razorpay_event, for payment.captured, in order (changes from
-- 20261224102000_email_outbox marked NEW):
--   1–2. webhook_events, then the event type, as before.
--   3. Lock our payments row by its Razorpay order id. None →
--      'unknown_order' (kept for review).
--   4. A second capture on a paid row → 'second_payment' (kept for review);
--      the same capture again → 'paid'.
--   5. An amount that differs from ours → 'amount_mismatch' (kept).
--   6. NEW: lock the order's delivery. If it is 'cancelled': the payment is
--      marked paid (Razorpay did take the money) and refunded at once
--      (refunded_at, as refund_cancelled_order does on a cancel), the event
--      is kept for review (reason paid_after_cancel), the refund email is
--      queued instead of a receipt, and the answer is 'paid_after_cancel'
--      (the webhook sends no receipt for it).
--   7. Otherwise the payment becomes paid and the receipt is queued →
--      'paid'.
-- Once: a redelivery stops at step 1, and a later capture with the same
-- payment id finds the row paid (step 4). unique (order_id, kind) and
-- unique (razorpay_payment_id, reason) hold it too.
-- The race with a cancel (deliveries_refund_cancelled_order): the cancel
-- holds the delivery row until it commits, so step 6 waits for it and then
-- reads 'cancelled'. A cancel that comes after step 6 finds the payment
-- paid and refunds it through its own trigger. Either way exactly one
-- refund. No deadlock: the cancel's trigger only touches a payment that is
-- already paid, and this function only updates the payment after taking
-- the delivery's lock.
-- payment.failed is unchanged.

alter table public.unmatched_payment_events
  drop constraint unmatched_payment_events_reason_check,
  add constraint unmatched_payment_events_reason_check
    check (reason in ('unknown_order', 'amount_mismatch', 'second_payment',
                      'paid_after_cancel'));

create or replace function public.record_razorpay_event(
  event_id text,
  event_type text,
  razorpay_order_id text,
  razorpay_payment_id text,
  amount_paise integer,
  captured_at timestamptz default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_payment public.payments;
  v_reason text;
  v_cancelled boolean;
begin
  insert into public.webhook_events (event_id, type)
  values (record_razorpay_event.event_id, event_type)
  on conflict do nothing;
  if not found then
    return 'duplicate';
  end if;

  if event_type not in ('payment.captured', 'payment.failed') then
    return 'ignored';
  end if;

  select p.* into v_payment
  from public.payments p
  where p.razorpay_order_id = record_razorpay_event.razorpay_order_id
  for update;

  if event_type = 'payment.captured' then
    v_reason := case
      when v_payment.id is null then 'unknown_order'
      when v_payment.status = 'paid'
        and v_payment.razorpay_payment_id
            is distinct from record_razorpay_event.razorpay_payment_id
        then 'second_payment'
      when v_payment.status = 'paid' then null
      when record_razorpay_event.amount_paise
           is distinct from v_payment.amount_paise
        then 'amount_mismatch'
    end;
    if v_reason is null and v_payment.status <> 'paid' then
      select d.status = 'cancelled' into v_cancelled
      from public.deliveries d
      where d.order_id = v_payment.order_id
      for update;
      if v_cancelled then
        v_reason := 'paid_after_cancel';
      end if;
    end if;
    if v_reason is not null then
      insert into public.unmatched_payment_events
        (event_id, event_type, reason, razorpay_order_id, razorpay_payment_id,
         amount_paise, payment_id, expected_paise)
      values
        (record_razorpay_event.event_id, event_type, v_reason,
         record_razorpay_event.razorpay_order_id,
         record_razorpay_event.razorpay_payment_id,
         record_razorpay_event.amount_paise, v_payment.id,
         v_payment.amount_paise)
      on conflict do nothing;
      if v_reason <> 'paid_after_cancel' then
        return v_reason;
      end if;
    end if;
    if v_payment.status = 'paid' then
      return 'paid';
    end if;
    -- The order's copy follows (copy_paid_at_to_order).
    update public.payments p
    set status = 'paid',
        razorpay_payment_id = record_razorpay_event.razorpay_payment_id,
        paid_at = coalesce(p.paid_at,
                           least(coalesce(record_razorpay_event.captured_at,
                                          now()),
                                 now())),
        refunded_at = case when v_cancelled then now() else p.refunded_at end
    where p.id = v_payment.id;
    -- A cancelled order's shopper gets the refund email; anyone else the
    -- receipt (sent by the webhook straight after, or by the sweep).
    insert into public.email_outbox (kind, order_id)
    select case when v_cancelled then 'refund' else 'receipt' end, o.id
    from public.orders o
    where o.id = v_payment.order_id and o.customer_email is not null
    on conflict do nothing;
    return case when v_cancelled then 'paid_after_cancel' else 'paid' end;
  end if;

  -- payment.failed
  if v_payment.id is null then
    return 'unknown_order';
  end if;
  if v_payment.status <> 'created' then
    return 'unchanged';
  end if;
  update public.payments p set status = 'failed' where p.id = v_payment.id;
  return 'failed';
end;
$$;

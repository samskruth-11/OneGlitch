-- A payment captured on a checkout that was already replaced is refunded,
-- not taken.
--
-- Before: place_order closes a cart's old order (orders.closed_at) once
-- Razorpay says nothing on it can still be paid, then makes a new one. A
-- payment window that outlived its hold (a phone that slept with the
-- window open, a payment started just after the server asked Razorpay)
-- could still pay the old Razorpay order. The capture then made the closed
-- order paid: a receipt, an order on the shop's board to pack, while the
-- shopper's new order could be paid as well. Nothing for a person to see.
--
-- Now record_razorpay_event, for payment.captured, in order (changes from
-- 20261224192000_email_snapshot marked NEW):
--   1–5. webhook_events, the event type, our payments row locked, a second
--        or same capture, an amount that differs: as before.
--   6. Lock the order's delivery. 'cancelled' → paid_after_cancel, as
--      before.
--   7. NEW: otherwise lock the order. Closed (closed_at set) → the delivery
--      is moved to 'cancelled' (so the board and the shopper's page show a
--      cancelled order, not one to pack), the payment is marked paid
--      (Razorpay did take the money) and refunded at once, the event is
--      kept for review (reason paid_after_close), the refund email is
--      queued instead of a receipt, and the answer is 'paid_after_close'
--      (the webhook sends a receipt only for 'paid').
--   8. Otherwise the payment becomes paid and the receipt is queued.
-- The delivery is cancelled before the payment is paid, so the cancel's
-- own refund trigger (refund_cancelled_order) finds nothing paid and stays
-- out: exactly one refund and one email.
--
-- The race with closing (place_order, close_checkout): both lock the
-- order row, then read the payment's status, then set closed_at. If they
-- lock first, step 7 waits for their commit and then reads closed_at. If
-- step 7 locks first, they wait, and their next read of the payment finds
-- it paid, so they don't close it (place_order's rule 1). Either way the
-- order is paid and open, or closed and refunded; never paid and closed.
-- No deadlock: this function takes payment, delivery, then order (the
-- paid_at copy trigger takes the order last already); closing takes the
-- order and only reads payments and deliveries.
--
-- The refund email says why: email_payload adds 'reason' ('replaced' when
-- the payment's review row says paid_after_close, else 'cancelled'), and
-- refundEmail words its first line from it. Rows already queued have no
-- reason and read as 'cancelled', which is what they were.
-- payment.failed is unchanged.

alter table public.unmatched_payment_events
  drop constraint unmatched_payment_events_reason_check,
  add constraint unmatched_payment_events_reason_check
    check (reason in ('unknown_order', 'amount_mismatch', 'second_payment',
                      'paid_after_cancel', 'paid_after_close'));

-- email_payload: as in 20261224104000_refund_email, plus the refund's
-- reason.
create or replace function public.email_payload(kind text, order_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case email_payload.kind
    when 'receipt' then jsonb_build_object(
      'to', o.customer_email,
      'shop', jsonb_build_object('name', s.name, 'city', s.city),
      'orderId', o.id,
      'orderPath', '/store/' || s.slug || '/order/' || o.view_token,
      'paidAt', p.paid_at,
      'razorpayPaymentId', p.razorpay_payment_id,
      'customer', jsonb_build_object('name', o.customer_name,
                                     'address', d.address),
      'lines', l.lines,
      'totalPaise', o.total_paise)
    when 'refund' then jsonb_build_object(
      'to', o.customer_email,
      'shop', jsonb_build_object('name', s.name, 'city', s.city),
      'orderId', o.id,
      'orderPath', '/store/' || s.slug || '/order/' || o.view_token,
      'refundedAt', p.refunded_at,
      'razorpayPaymentId', p.razorpay_payment_id,
      'customer', jsonb_build_object('name', o.customer_name),
      'lines', l.lines,
      'refundedPaise', p.amount_paise,
      'reason', case when exists (
                       select 1 from public.unmatched_payment_events u
                       where u.payment_id = p.id
                         and u.reason = 'paid_after_close')
                     then 'replaced' else 'cancelled' end)
  end
  from public.orders o
  join public.shops s on s.id = o.shop_id
  join public.deliveries d on d.order_id = o.id
  join public.payments p on p.order_id = o.id
  cross join lateral (
    select jsonb_agg(
      jsonb_build_object('name', i.product_name ->> 'en',
                         'quantity', i.qty,
                         'unitPricePaise', i.unit_price_paise)
      order by i.product_name ->> 'en', i.id) as lines
    from public.order_items i
    where i.order_id = o.id
  ) l
  where o.id = email_payload.order_id
    and p.status = 'paid'
    and o.customer_email is not null
    and (email_payload.kind = 'receipt'
         or (email_payload.kind = 'refund' and p.refunded_at is not null));
$$;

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
  v_cancelled boolean := false;
  v_closed boolean := false;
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
      select coalesce(d.status = 'cancelled', false) into v_cancelled
      from public.deliveries d
      where d.order_id = v_payment.order_id
      for update;
      if v_cancelled then
        v_reason := 'paid_after_cancel';
      else
        select coalesce(o.closed_at is not null, false) into v_closed
        from public.orders o
        where o.id = v_payment.order_id
        for update;
        if v_closed then
          v_reason := 'paid_after_close';
        end if;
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
      if v_reason not in ('paid_after_cancel', 'paid_after_close') then
        return v_reason;
      end if;
    end if;
    if v_payment.status = 'paid' then
      return 'paid';
    end if;
    -- A replaced checkout's order is cancelled while its payment is still
    -- unpaid, so refund_cancelled_order has nothing to refund.
    if v_closed then
      update public.deliveries d
      set status = 'cancelled'
      where d.order_id = v_payment.order_id and d.status <> 'cancelled';
    end if;
    -- The order's copy follows (copy_paid_at_to_order).
    update public.payments p
    set status = 'paid',
        razorpay_payment_id = record_razorpay_event.razorpay_payment_id,
        paid_at = coalesce(p.paid_at,
                           least(coalesce(record_razorpay_event.captured_at,
                                          now()),
                                 now())),
        refunded_at = case when v_cancelled or v_closed then now()
                           else p.refunded_at end
    where p.id = v_payment.id;
    -- A cancelled or replaced order's shopper gets the refund email; anyone
    -- else the receipt (sent by the webhook straight after, or the sweep).
    perform public.queue_email(
      case when v_cancelled or v_closed then 'refund' else 'receipt' end,
      v_payment.order_id);
    return case when v_cancelled then 'paid_after_cancel'
                when v_closed then 'paid_after_close'
                else 'paid' end;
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

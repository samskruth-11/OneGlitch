-- Why a payment was refunded, kept on the payment: payments.refund_reason.
--
-- Two things refund a payment: the shop cancels a paid order
-- (refund_cancelled_order), or a payment lands on an order that can't take
-- it (record_razorpay_event: cancelled → paid_after_cancel, a checkout
-- already replaced by a newer one → paid_after_close). Until now only the
-- refund email knew which (email_payload read the review row), so the
-- shopper's order page said "{shop} cancelled this order" for a replaced
-- checkout, and the owner's board couldn't tell one from the other.
--
-- Now, in the transaction that refunds:
--   - refunded_at and refund_reason are set together ('cancelled' or
--     'replaced'), by both writers; a CHECK keeps them together.
--   - email_payload, order_status and the board read refund_reason.
--     order_status adds 'refund' (null, 'cancelled' or 'replaced').
--   - Shop members may read it, as they read refunded_at.
-- Payments refunded before this migration get their reason from the
-- review row (replaced) or else 'cancelled', which is what they were.
-- Everything else in the functions below is as in
-- 20261224210000_paid_after_close, 20261224192000_email_snapshot and
-- 20261211153000_order_status (changes marked NEW).

alter table public.payments
  add column refund_reason text
    check (refund_reason in ('cancelled', 'replaced'));

update public.payments p
set refund_reason = case when exists (
                           select 1 from public.unmatched_payment_events u
                           where u.payment_id = p.id
                             and u.reason = 'paid_after_close')
                         then 'replaced' else 'cancelled' end
where p.refunded_at is not null;

alter table public.payments
  add constraint payments_refund_reason_with_refund
    check ((refunded_at is null) = (refund_reason is null));

grant select (refund_reason) on public.payments to authenticated;

-- A shop's cancel of a paid order. NEW: the reason.
create or replace function public.refund_cancelled_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments p
  set refunded_at = now(),
      refund_reason = 'cancelled'
  where p.order_id = new.order_id
    and p.status = 'paid'
    and p.refunded_at is null;
  if found then
    perform public.queue_email('refund', new.order_id);
  end if;
  return null;
end;
$$;

-- What the order page shows. NEW: 'refund'.
create or replace function public.order_status(view_token text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'orderId', o.id,
    'shop', jsonb_build_object('slug', s.slug, 'name', s.name),
    'placedAt', o.created_at,
    'totalPaise', o.total_paise,
    -- null if the payment never started (no payments row).
    'payment', p.status,
    'delivery', d.status,
    -- null unless the payment was refunded.
    'refund', p.refund_reason,
    -- When the status last moved: greatest() skips nulls.
    'updatedAt', greatest(o.created_at, p.paid_at, d.updated_at),
    'lines', (
      select coalesce(jsonb_agg(
               jsonb_build_object('name', i.product_name, 'quantity', i.qty)
               order by i.product_name ->> 'en', i.id), '[]'::jsonb)
      from public.order_items i
      where i.order_id = o.id
    )
  )
  from public.orders o
  join public.shops s on s.id = o.shop_id
  join public.deliveries d on d.order_id = o.id
  left join public.payments p on p.order_id = o.id
  where o.view_token = order_status.view_token;
$$;

-- The refund email's details. NEW: the reason from the payment.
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
      -- NEW: from the payment.
      'reason', p.refund_reason)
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

-- The webhook's event. NEW: refund_reason with refunded_at.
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
                           else p.refunded_at end,
        -- NEW: why.
        refund_reason = case when v_cancelled then 'cancelled'
                             when v_closed then 'replaced'
                             else p.refund_reason end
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

-- When a shop cancels an order that was paid, the shopper is refunded and
-- told so by email.
--
-- Payments here are in Razorpay's test mode, so no money moves and
-- Razorpay's refund API isn't called: cancelling a paid order records the
-- refund (payments.refunded_at) and queues the refund email. The shopper
-- gets the same email a real refund would send.
--
-- In order, in the transaction that moves the delivery to 'cancelled' (the
-- board's cancel, a member's update of deliveries.status):
--   1. The trigger below stamps payments.refunded_at, only if the payment is
--      paid (captured) and has no refund yet.
--   2. If it stamped one, it queues a 'refund' row in email_outbox for the
--      order (if the order has an email). unique (order_id, kind) and the
--      "no refund yet" rule make it once per order, whatever happens later.
--   3. The email-outbox sweep (every minute) sends it: refundEmail, with
--      Idempotency-Key 'refund/<order id>'.
-- All or nothing: if the queue insert failed, the cancel is undone too.
-- An order cancelled before it was paid has nothing to refund: no email.
--
-- Where a real refund would go: before the email, the refund row's sender
-- would call Razorpay (POST /v1/payments/<payment id>/refund, header
-- X-Refund-Idempotency = the order id, so a retry never refunds twice),
-- store Razorpay's refund id on the payment, and only then send. The outbox
-- row is already the work item that is retried until that succeeds.
--
-- Orders cancelled before this migration (the demo seed's) have no
-- refunded_at and get no email.

alter table public.payments
  add column refunded_at timestamptz,
  -- Only a captured payment can be refunded.
  add constraint payments_refund_only_when_paid
    check (refunded_at is null or status = 'paid');

-- Shop members may see that an order was refunded.
grant select (refunded_at) on public.payments to authenticated;

-- security definer: members cancel as `authenticated`, which may neither
-- update payments nor write to the outbox. It touches one payment and one
-- outbox row of the order being cancelled, nothing else.
create function public.refund_cancelled_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments p
  set refunded_at = now()
  where p.order_id = new.order_id
    and p.status = 'paid'
    and p.refunded_at is null;
  if found then
    insert into public.email_outbox (kind, order_id)
    select 'refund', o.id
    from public.orders o
    where o.id = new.order_id and o.customer_email is not null
    on conflict do nothing;
  end if;
  return null;
end;
$$;

create trigger deliveries_refund_cancelled_order
  after update of status on public.deliveries
  for each row
  when (new.status = 'cancelled' and old.status is distinct from new.status)
  execute function public.refund_cancelled_order();

revoke all on function public.refund_cancelled_order()
  from public, anon, authenticated, service_role;

-- email_payload: the receipt as in 20261224102000_email_outbox, plus the
-- refund (only for a refunded payment).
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
      'refundedPaise', p.amount_paise)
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

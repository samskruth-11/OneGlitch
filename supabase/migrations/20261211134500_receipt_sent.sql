-- Receipts e: what the webhook needs to email a receipt exactly once.
--
-- The flow (razorpay-webhook, Receipts f), for a payment.captured event:
--   1. record_razorpay_event marks the payment paid and now also stamps
--      paid_at (the time on the receipt). Its answer is 'paid', or
--      'duplicate' when Razorpay delivers the same event again.
--   2. On either answer the webhook calls receipt_for(razorpay order id).
--      It returns the receipt's details only while the payment is paid, the
--      order has an email and receipt_sent_at is still empty; otherwise null
--      (nothing to send).
--   3. The webhook sends the email through Resend (Idempotency-Key = the
--      order id), then calls mark_receipt_sent.
-- What can go wrong: the send fails → no mark, the webhook answers 500,
-- Razorpay retries, step 2 finds it unsent and tries again. The send works
-- but the mark is lost → the retry sends again with the same Idempotency-Key,
-- and Resend doesn't deliver a second copy (it keeps keys for 24 hours).
--
-- The marks live on payments, not orders: there is one payments row per
-- order (one_payment_per_order), and service_role may already update it.
-- Orders stay insert-only.

alter table public.payments
  add column paid_at timestamptz,
  add column receipt_sent_at timestamptz,
  -- A receipt is only ever sent for a paid payment.
  add constraint payments_receipt_only_when_paid
    check (receipt_sent_at is null or status = 'paid');

-- Unchanged from 20261211053702_record_razorpay_event except one line:
-- marking a payment paid also stamps paid_at.
create or replace function public.record_razorpay_event(
  event_id text,
  event_type text,
  razorpay_order_id text,
  razorpay_payment_id text,
  amount_paise integer
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_payment public.payments;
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
  if not found then
    return 'unknown_order';
  end if;

  if event_type = 'payment.captured' then
    if v_payment.status = 'paid' then
      return 'paid';
    end if;
    if record_razorpay_event.amount_paise is distinct from v_payment.amount_paise
    then
      return 'amount_mismatch';
    end if;
    update public.payments p
    set status = 'paid',
        razorpay_payment_id = record_razorpay_event.razorpay_payment_id,
        paid_at = now()
    where p.id = v_payment.id;
    return 'paid';
  end if;

  -- payment.failed
  if v_payment.status <> 'created' then
    return 'unchanged';
  end if;
  update public.payments p set status = 'failed' where p.id = v_payment.id;
  return 'failed';
end;
$$;

-- The receipt for a paid order, shaped like the Receipt type in
-- supabase/functions/razorpay-webhook/receipt-email.ts plus the address to
-- send it to. Null when there is nothing to send (see step 2 above).
-- Lines are sorted by English name so the email is the same on every try.
create function public.receipt_for(razorpay_order_id text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'to', o.customer_email,
    'shop', jsonb_build_object('name', s.name, 'city', s.city),
    'orderId', o.id,
    'paidAt', p.paid_at,
    'razorpayPaymentId', p.razorpay_payment_id,
    'customer', jsonb_build_object('name', o.customer_name,
                                   'address', d.address),
    'lines', (
      select jsonb_agg(
        jsonb_build_object('name', i.product_name ->> 'en',
                           'quantity', i.qty,
                           'unitPricePaise', i.unit_price_paise)
        order by i.product_name ->> 'en', i.id)
      from public.order_items i
      where i.order_id = o.id
    ),
    'totalPaise', o.total_paise
  )
  from public.payments p
  join public.orders o on o.id = p.order_id
  join public.shops s on s.id = o.shop_id
  join public.deliveries d on d.order_id = o.id
  where p.razorpay_order_id = receipt_for.razorpay_order_id
    and p.status = 'paid'
    and p.paid_at is not null
    and p.receipt_sent_at is null
    and o.customer_email is not null;
$$;

-- Stamps the receipt as sent. True the first time, false after (or when the
-- payment isn't paid), so a second mark never moves the time.
create function public.mark_receipt_sent(razorpay_order_id text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.payments p
  set receipt_sent_at = now()
  where p.razorpay_order_id = mark_receipt_sent.razorpay_order_id
    and p.status = 'paid'
    and p.receipt_sent_at is null;
  return found;
end;
$$;

-- Only the server side may read receipts or mark them sent.
revoke all on function public.receipt_for(text), public.mark_receipt_sent(text)
  from public, anon, authenticated;
grant execute on function
  public.receipt_for(text), public.mark_receipt_sent(text)
  to service_role;

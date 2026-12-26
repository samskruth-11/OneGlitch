-- Payment events that match no order are kept for a person to review.
--
-- Until now record_razorpay_event marked such an event seen in
-- webhook_events and answered 'unknown_order' or 'amount_mismatch': the
-- webhook answered 200, Razorpay stopped sending it, and the only trace was
-- a log line. Money can be behind such an event (a capture on a Razorpay
-- order we don't know, a different amount, a second capture on an order
-- that is already paid), so it now also goes into unmatched_payment_events,
-- in the same transaction as the webhook_events row.
--
-- record_razorpay_event, in order (changes from 20261211134500_receipt_sent
-- marked NEW):
--   1. Insert the event id into webhook_events. Already there → 'duplicate'.
--      A redelivery of an event stops here, so it never adds a second
--      review row either.
--   2. Only payment.captured and payment.failed go on; others → 'ignored'.
--   3. Find our payments row by its Razorpay order id. None → 'unknown_order';
--      NEW: a captured one is kept for review (reason unknown_order).
--   4. payment.captured on a row that is already paid: the same payment id →
--      'paid' (unchanged). NEW: a different payment id is a second capture
--      on one order (the shopper paid twice) → kept for review (reason
--      second_payment), answer 'second_payment' (no receipt is sent for it).
--   5. payment.captured with an amount that differs from ours →
--      'amount_mismatch'; NEW: kept for review with both amounts.
--   6. Otherwise the row becomes paid → 'paid'. payment.failed as before.
-- Failed events that match no order aren't kept: no money moved.
--
-- Who can read the table: nobody through the public API (RLS on, no
-- policies, no grants to anon or authenticated). The webhook (service_role)
-- inserts; a person reviews it in the database (SQL editor or dashboard) and
-- sets reviewed_at. An unknown order has no shop, so shop owners can't be
-- the ones to look at it.

create table public.unmatched_payment_events (
  -- One row per event: the webhook_events row is the guard against a
  -- redelivery, and this key is the second guard.
  event_id text primary key
    references public.webhook_events (event_id) on delete restrict,
  event_type text not null check (char_length(event_type) between 1 and 100),
  reason text not null
    check (reason in ('unknown_order', 'amount_mismatch', 'second_payment')),
  -- As Razorpay sent them; the order id can be missing (a payment made
  -- without an order).
  razorpay_order_id text check (razorpay_order_id ~ '^order_[A-Za-z0-9]+$'),
  razorpay_payment_id text check (razorpay_payment_id ~ '^pay_[A-Za-z0-9]+$'),
  amount_paise integer check (amount_paise > 0),
  -- Our payments row and its amount, when the order is ours.
  payment_id uuid references public.payments (id) on delete restrict,
  expected_paise integer check (expected_paise > 0),
  received_at timestamptz not null default now(),
  -- Set by the person who looked at it (and, say, refunded it in Razorpay).
  reviewed_at timestamptz,
  -- Razorpay sends a test-mode event again by hand with a NEW event id: the
  -- same payment and reason is still one row.
  unique (razorpay_payment_id, reason)
);

alter table public.unmatched_payment_events enable row level security;

-- "What's still to review", newest first.
create index unmatched_payment_events_to_review_idx
  on public.unmatched_payment_events (received_at desc)
  where reviewed_at is null;

-- The foreign key to payments (the event_id one is the primary key).
create index unmatched_payment_events_payment_id_idx
  on public.unmatched_payment_events (payment_id);

revoke all on public.unmatched_payment_events
  from anon, authenticated, service_role;
grant select, insert on public.unmatched_payment_events to service_role;
grant update (reviewed_at) on public.unmatched_payment_events to service_role;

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
  v_reason text;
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
      return v_reason;
    end if;
    if v_payment.status = 'paid' then
      return 'paid';
    end if;
    update public.payments p
    set status = 'paid',
        razorpay_payment_id = record_razorpay_event.razorpay_payment_id,
        paid_at = now()
    where p.id = v_payment.id;
    return 'paid';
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

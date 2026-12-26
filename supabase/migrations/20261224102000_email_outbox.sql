-- An outbox for the emails we send to shoppers (receipts now, refund notes
-- next), so a send that fails is tried again later instead of being lost.
--
-- Before: the webhook sent the receipt inside Razorpay's request and relied
-- on Razorpay's redelivery to retry. A failure Razorpay's retries couldn't
-- fix (the quota, the domain, the key), or one that outlasted them, was
-- never sent.
--
-- Now, in order:
--   1. Queue: record_razorpay_event, in the transaction that marks the
--      payment paid, adds a 'receipt' row for the order (if it has an email).
--      One row per order and kind (unique), so a redelivery adds nothing.
--   2. Claim: a sender calls claim_emails, which takes due rows with
--      FOR UPDATE SKIP LOCKED and marks them 'sending' with a fresh claim id
--      and a 5-minute lease, counting the attempt. Two senders at once never
--      get the same row. Each row comes with the email's details
--      (email_payload).
--   3. Send: the sender sends through Resend with the Idempotency-Key
--      '<kind>/<order id>' (kept 24 hours by Resend).
--   4. Finish: finish_email with the claim id. 'sent' → done (and, for a
--      receipt, payments.receipt_sent_at). 'retry' → pending again after a
--      backoff of 1, 3, 9, 27, 81, 243 minutes, then 12 hours, until the 8th
--      attempt, then 'failed' (kept, with the last error code, for a person).
--      'quota' (Resend's daily or monthly quota) → the same, but never sooner
--      than the quota can reset (midnight UTC for the daily one, a day for
--      the monthly one), and the sender stops its run. 'release' → claimed
--      but not tried (the run stopped): pending, the attempt not counted.
-- Who sends: the webhook straight after the payment (claiming only that
-- order's receipt), and the email-outbox Edge Function every minute
-- (20261224103000_email_outbox_cron) for everything due.
-- What can go wrong:
--   - The sender dies between claim and finish: the lease runs out and the
--     next claim takes the row again (attempt counted; after the 8th it
--     becomes 'failed').
--   - The email went out but the finish was lost: the next try sends again
--     with the same Idempotency-Key, and Resend doesn't deliver a second copy
--     within 24 hours. The lease and backoff keep every retry well inside
--     that window, except the 12-hour waits at the end.
--   - A late finish from a sender whose lease ran out: its claim id no longer
--     matches, so it changes nothing ('stale').
--
-- Replaced: receipt_for and mark_receipt_sent (20261211134500_receipt_sent,
-- 20261212053000_receipt_track_link). email_payload builds the same receipt.
-- Receipts already waiting (one paid order on the live database, from 11 Dec
-- 2026) are not queued: an email two weeks late would confuse more than it
-- helps.

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('receipt', 'refund')),
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 8),
  next_attempt_at timestamptz not null default now(),
  claim_id uuid,
  claimed_until timestamptz,
  -- Resend's error name or our own short code: never an address.
  last_error text check (char_length(last_error) between 1 and 100),
  resend_id text check (char_length(resend_id) between 1 and 100),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  -- One email of each kind per order. Leads with order_id: the foreign key's
  -- index too.
  unique (order_id, kind),
  check ((status = 'sending') = (claim_id is not null)),
  check ((status = 'sending') = (claimed_until is not null)),
  check ((status = 'sent') = (sent_at is not null))
);

alter table public.email_outbox enable row level security;

-- What claim_emails looks for: due rows, and claims whose lease ran out.
create index email_outbox_due_idx
  on public.email_outbox (next_attempt_at) where status = 'pending';
create index email_outbox_claimed_idx
  on public.email_outbox (claimed_until) where status = 'sending';

-- Only the server (service_role) works the outbox. No delete: it's a record.
revoke all on public.email_outbox from anon, authenticated, service_role;
grant select, insert, update on public.email_outbox to service_role;

-- The details an email needs, shaped like the Edge Functions' types
-- (supabase/functions/_shared/email/*.ts) plus the address. Null when there
-- is nothing to send (no email; a receipt for a payment that isn't paid).
-- Lines are sorted by English name so the email is the same on every try
-- (Resend refuses the same Idempotency-Key with a different body).
create function public.email_payload(kind text, order_id uuid)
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
    'orderPath', '/store/' || s.slug || '/order/' || o.view_token,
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
  from public.orders o
  join public.shops s on s.id = o.shop_id
  join public.deliveries d on d.order_id = o.id
  join public.payments p on p.order_id = o.id
  where o.id = email_payload.order_id
    and email_payload.kind = 'receipt'
    and p.status = 'paid'
    and o.customer_email is not null;
$$;

-- 2. Claim up to max_count due emails (at most 50). for_razorpay_order and
-- only_kind narrow it to one order's email (the webhook's straight send).
create function public.claim_emails(
  max_count integer default 10,
  for_razorpay_order text default null,
  only_kind text default null
)
returns table (id uuid, kind text, claim_id uuid, attempts integer,
               payload jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  -- A sender died after the last allowed attempt: give the row up.
  update public.email_outbox e
  set status = 'failed', claim_id = null, claimed_until = null,
      last_error = coalesce(e.last_error, 'abandoned')
  where e.status = 'sending' and e.claimed_until < now() and e.attempts >= 8;

  return query
  with due as (
    select e.id
    from public.email_outbox e
    where ((e.status = 'pending' and e.next_attempt_at <= now())
           or (e.status = 'sending' and e.claimed_until < now()))
      and (only_kind is null or e.kind = only_kind)
      and (for_razorpay_order is null or e.order_id = (
             select p.order_id from public.payments p
             where p.razorpay_order_id = for_razorpay_order))
    order by e.next_attempt_at
    limit greatest(least(max_count, 50), 0)
    for update skip locked
  )
  update public.email_outbox e
  set status = 'sending',
      attempts = e.attempts + 1,
      claim_id = gen_random_uuid(),
      claimed_until = now() + interval '5 minutes'
  from due
  where e.id = due.id
  returning e.id, e.kind, e.claim_id, e.attempts,
            public.email_payload(e.kind, e.order_id);
end;
$$;

-- 4. Finish a claimed email. Returns its new status, or 'stale' when the
-- claim is no longer this sender's.
create function public.finish_email(
  outbox_id uuid,
  claim uuid,
  outcome text,
  error_code text default null,
  sent_id text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.email_outbox;
  v_wait interval;
begin
  if outcome not in ('sent', 'retry', 'quota', 'release') then
    raise exception 'Unknown outcome %.', outcome using errcode = '22023';
  end if;

  select e.* into v_row
  from public.email_outbox e
  where e.id = outbox_id and e.claim_id = claim and e.status = 'sending'
  for update;
  if not found then
    return 'stale';
  end if;

  if outcome = 'sent' then
    update public.email_outbox e
    set status = 'sent', sent_at = now(), claim_id = null,
        claimed_until = null, last_error = null,
        resend_id = left(sent_id, 100)
    where e.id = v_row.id;
    if v_row.kind = 'receipt' then
      update public.payments p
      set receipt_sent_at = coalesce(p.receipt_sent_at, now())
      where p.order_id = v_row.order_id and p.status = 'paid';
    end if;
    return 'sent';
  end if;

  if outcome = 'release' then
    update public.email_outbox e
    set status = 'pending', attempts = greatest(e.attempts - 1, 0),
        claim_id = null, claimed_until = null
    where e.id = v_row.id;
    return 'pending';
  end if;

  -- retry or quota: 1 minute × 3^(attempt − 1), at most 12 hours.
  v_wait := least(interval '12 hours',
                  interval '1 minute' * power(3, v_row.attempts - 1));
  if outcome = 'quota' then
    v_wait := greatest(v_wait, case error_code
      when 'daily_quota_exceeded' then
        (date_trunc('day', now() at time zone 'utc') + interval '1 day 5 minutes')
          at time zone 'utc' - now()
      else interval '1 day'
    end);
  end if;

  update public.email_outbox e
  set status = case when e.attempts >= 8 then 'failed' else 'pending' end,
      next_attempt_at = now() + v_wait,
      claim_id = null, claimed_until = null,
      last_error = left(coalesce(error_code, outcome), 100)
  where e.id = v_row.id;
  return case when v_row.attempts >= 8 then 'failed' else 'pending' end;
end;
$$;

drop function public.receipt_for(text);
drop function public.mark_receipt_sent(text);

-- 1. record_razorpay_event: everything from 20261224101000_order_paid_at,
-- plus queueing the receipt when a payment becomes paid.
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
    -- The order's copy follows (copy_paid_at_to_order).
    update public.payments p
    set status = 'paid',
        razorpay_payment_id = record_razorpay_event.razorpay_payment_id,
        paid_at = coalesce(p.paid_at,
                           least(coalesce(record_razorpay_event.captured_at,
                                          now()),
                                 now()))
    where p.id = v_payment.id;
    -- The receipt, sent by the webhook straight after or by the sweep.
    insert into public.email_outbox (kind, order_id)
    select 'receipt', o.id
    from public.orders o
    where o.id = v_payment.order_id and o.customer_email is not null
    on conflict do nothing;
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

-- Only the server may work the outbox.
revoke all on function
  public.email_payload(text, uuid),
  public.claim_emails(integer, text, text),
  public.finish_email(uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function
  public.email_payload(text, uuid),
  public.claim_emails(integer, text, text),
  public.finish_email(uuid, uuid, text, text, text)
  to service_role;

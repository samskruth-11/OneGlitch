-- Every try of an email sends the same body: the email's details are saved
-- in its outbox row when it is queued.
--
-- Before: claim_emails built the payload afresh on every try
-- (email_payload, reading the shop's live name and city, the lines, the
-- amounts). A shop renamed between two tries sent the same Idempotency-Key
-- with a different body; Resend refuses that (409
-- invalid_idempotent_request), and the sender took it as 'retry' until the
-- row failed after 8 attempts, so the email was never sent.
--
-- Now, in order:
--   1. Queue: queue_email(kind, order id) builds the payload once
--      (email_payload: shop name, city and page path, the lines, amounts,
--      customer, paid or refunded time, address) and saves it in
--      email_outbox.payload with the row. It is called where emails are
--      queued: record_razorpay_event (the receipt, or the refund for a
--      capture on a cancelled order) and refund_cancelled_order (a cancel).
--      No payload (no email address) → no row.
--   2. Claim: claim_emails hands out the saved payload, never a new one.
--   3. Send: the same key and the same body on every try.
--   4. Finish: NEW outcome 'conflict' (Resend's 409
--      invalid_idempotent_request, which a snapshot should make impossible)
--      → 'failed' at once with that code as last_error, for a person: no
--      retry can succeed. The attempt stands.
-- Rows already in the outbox get their payload built now (the two on the
-- live database are sent).
-- A known cost: the email shows the shop as it was when the email was
-- queued. That is what the shopper saw when they paid.
--
-- claim_emails and finish_email keep everything from
-- 20261224190000_email_quota_block; record_razorpay_event everything from
-- 20261224191000_paid_after_cancel; refund_cancelled_order everything from
-- 20261224104000_refund_email.

alter table public.email_outbox
  add column payload jsonb;

update public.email_outbox e
set payload = public.email_payload(e.kind, e.order_id);

-- Every email still to send has its snapshot.
alter table public.email_outbox
  add constraint email_outbox_payload_to_send
    check (payload is not null or status in ('sent', 'failed'));

-- 1. Queue one email of a kind for an order, with its snapshot. Once per
-- order and kind (unique (order_id, kind)).
create function public.queue_email(kind text, order_id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  insert into public.email_outbox (kind, order_id, payload)
  select queue_email.kind, queue_email.order_id, x.payload
  from (select public.email_payload(queue_email.kind,
                                    queue_email.order_id) as payload) x
  where x.payload is not null
  on conflict do nothing;
$$;

revoke all on function public.queue_email(text, uuid)
  from public, anon, authenticated;
grant execute on function public.queue_email(text, uuid) to service_role;

-- 2. claim_emails: as in 20261224190000_email_quota_block, but the saved
-- payload.
create or replace function public.claim_emails(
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

  if exists (select 1 from public.email_sender_state s
             where s.blocked_until > now()) then
    return;
  end if;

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
  returning e.id, e.kind, e.claim_id, e.attempts, e.payload;
end;
$$;

-- 4. finish_email: as in 20261224190000_email_quota_block, plus 'conflict'.
create or replace function public.finish_email(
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
  v_reset timestamptz;
begin
  if outcome not in ('sent', 'retry', 'quota', 'conflict', 'release') then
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

  if outcome = 'conflict' then
    update public.email_outbox e
    set status = 'failed', claim_id = null, claimed_until = null,
        last_error = left(coalesce(error_code, 'conflict'), 100)
    where e.id = v_row.id;
    return 'failed';
  end if;

  if outcome = 'quota' then
    -- Any other code is taken as the daily quota: the shorter wait.
    error_code := case when error_code = 'monthly_quota_exceeded'
                       then error_code else 'daily_quota_exceeded' end;
    v_reset := case error_code
      when 'monthly_quota_exceeded' then
        date_trunc('month', now() at time zone 'utc')
          + interval '1 month 5 minutes'
      else
        date_trunc('day', now() at time zone 'utc') + interval '1 day 5 minutes'
    end at time zone 'utc';
    update public.email_outbox e
    set status = 'pending', attempts = greatest(e.attempts - 1, 0),
        next_attempt_at = v_reset, claim_id = null, claimed_until = null,
        last_error = error_code
    where e.id = v_row.id;
    update public.email_sender_state s
    set blocked_until = v_reset, blocked_by = error_code
    where s.id and (s.blocked_until is null or s.blocked_until < v_reset);
    return 'pending';
  end if;

  -- retry: 1 minute × 3^(attempt − 1), at most 12 hours.
  v_wait := least(interval '12 hours',
                  interval '1 minute' * power(3, v_row.attempts - 1));
  update public.email_outbox e
  set status = case when e.attempts >= 8 then 'failed' else 'pending' end,
      next_attempt_at = now() + v_wait,
      claim_id = null, claimed_until = null,
      last_error = left(coalesce(error_code, outcome), 100)
  where e.id = v_row.id;
  return case when v_row.attempts >= 8 then 'failed' else 'pending' end;
end;
$$;

-- refund_cancelled_order: as in 20261224104000_refund_email, queueing
-- through queue_email.
create or replace function public.refund_cancelled_order()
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
    perform public.queue_email('refund', new.order_id);
  end if;
  return null;
end;
$$;

-- record_razorpay_event: as in 20261224191000_paid_after_cancel, queueing
-- through queue_email.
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
    perform public.queue_email(
      case when v_cancelled then 'refund' else 'receipt' end,
      v_payment.order_id);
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

-- A used-up Resend quota pauses all sending until the quota resets, and
-- costs no email any of its attempts.
--
-- Before (20261224102000_email_outbox): a quota refusal counted as one of
-- the row's 8 attempts and waited a day at most. A monthly quota used up in
-- the middle of a month turned every queued receipt and refund 'failed' for
-- good within about 8 days, and each due row went on trying (one request a
-- minute) into the same wall.
--
-- Now, in order:
--   1. A send is refused with daily_quota_exceeded or
--      monthly_quota_exceeded. The sender stops its run (outbox.ts) and
--      finishes the email 'quota'.
--   2. finish_email puts that email back to 'pending' with its attempt
--      given back, due at the reset: 00:05 UTC tomorrow for the daily quota
--      (Resend resets it at midnight UTC), 00:05 UTC on the 1st of next
--      month for the monthly one (Resend's docs give no time; a plan's
--      month is taken to start then). The 5 minutes keep a clock a little
--      behind from costing a whole day.
--   3. It also sets email_sender_state.blocked_until to that reset (never
--      earlier than a block already there). Until then claim_emails hands
--      out nothing, so no email is tried and none spends an attempt, and
--      the cron job makes no request at all.
--   4. After the reset, the next run claims what is due as usual.
-- A wrong guess at the monthly reset costs one refused request on the 1st
-- and another block until the 1st after: still no attempt spent.
--
-- Resend keeps an Idempotency-Key for 24 hours. An email that waits longer
-- (a monthly quota) goes out on its next try as a fresh request. That is
-- right: every try before it was refused, so nothing was delivered that the
-- key would have to stop. Resend's docs don't say whether a refused
-- request's key is kept; if it were, a try within 24 hours of the refusal
-- would get the same refusal back and wait one more day, never more.

create table public.email_sender_state (
  -- One row: the whole sender.
  id boolean primary key default true check (id),
  blocked_until timestamptz,
  blocked_by text
    check (blocked_by in ('daily_quota_exceeded', 'monthly_quota_exceeded')),
  check ((blocked_until is null) = (blocked_by is null))
);

insert into public.email_sender_state default values;

alter table public.email_sender_state enable row level security;

-- Only the server (service_role) reads it; finish_email sets it.
revoke all on public.email_sender_state
  from anon, authenticated, service_role;
grant select on public.email_sender_state to service_role;
grant update (blocked_until, blocked_by)
  on public.email_sender_state to service_role;

-- claim_emails: as in 20261224102000_email_outbox, but nothing while the
-- sender is blocked.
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
  returning e.id, e.kind, e.claim_id, e.attempts,
            public.email_payload(e.kind, e.order_id);
end;
$$;

-- finish_email: as in 20261224102000_email_outbox, except 'quota' (above).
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

-- The sweep job (20261224103000_email_outbox_cron), plus: no request while
-- the sender is blocked. Scheduling under the same name replaces the job.
select cron.schedule(
  'email-outbox-sweep',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'project_url') || '/functions/v1/email-outbox',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-outbox-token', (select decrypted_secret from vault.decrypted_secrets
                         where name = 'email_outbox_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
  where exists (
    select 1 from public.email_outbox e
    where (e.status = 'pending' and e.next_attempt_at <= now())
       or (e.status = 'sending' and e.claimed_until < now()))
    and not exists (
    select 1 from public.email_sender_state s
    where s.blocked_until > now());
  $job$
);

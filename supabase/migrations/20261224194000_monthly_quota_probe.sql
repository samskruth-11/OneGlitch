-- A used-up monthly quota blocks sending for one day at a time.
--
-- Before (20261224190000_email_quota_block): the block lasted until 00:05
-- UTC on the 1st of next month. Resend's docs don't say when the monthly
-- quota resets; if it resets on the account's billing date instead, a
-- refusal mid-month would have held every email for up to about two weeks
-- after the quota was back.
--
-- Now, for monthly_quota_exceeded: the email and the sender are blocked
-- until now() + 1 day. After that one email is tried (the first claim of
-- the next sweep): sent → the quota is back and everything due goes out;
-- refused again → one more day. So at most one probe request a day while
-- blocked, still with no attempt spent (the refusal gives it back).
-- The daily quota is unchanged: blocked until 00:05 UTC, just after Resend
-- resets it at midnight UTC.
--
-- finish_email keeps everything from 20261224193000_email_payload_retention.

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
        resend_id = left(sent_id, 100), payload = null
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
      when 'monthly_quota_exceeded' then now() + interval '1 day'
      else (date_trunc('day', now() at time zone 'utc')
            + interval '1 day 5 minutes') at time zone 'utc'
    end;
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

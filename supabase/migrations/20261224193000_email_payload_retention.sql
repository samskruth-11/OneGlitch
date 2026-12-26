-- An email's saved details (email_outbox.payload) are kept only while they
-- may still be needed.
--
-- The payload holds the shopper's email address, name, delivery address and
-- order link (20261224192000_email_snapshot). Before, it stayed in the row
-- forever. Now (least personal data kept):
--   - Sent: finish_email clears it in the same update that marks the row
--     'sent'. The row keeps what the record needs (kind, order, times,
--     Resend's id), none of it personal.
--   - Failed: kept for 30 days after the email was queued, so a person can
--     see what didn't go out and send it by hand, then cleared by the daily
--     cleanup job (03:17 UTC).
--   - Pending or sending: kept; it is what the next try sends.
-- Rows sent before this migration are cleared now.
--
-- The daily job 'cron-run-history-cleanup' now calls run_daily_cleanup(),
-- which does both cleanups (failed payloads, and pg_cron's run history older
-- than 7 days as before), so one job and one statement.
--
-- finish_email keeps everything from 20261224192000_email_snapshot.

update public.email_outbox set payload = null
where status = 'sent' and payload is not null;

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

-- The daily cleanup. Returns how many failed emails' details it cleared.
create function public.run_daily_cleanup()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cleared integer;
begin
  update public.email_outbox e
  set payload = null
  where e.status = 'failed' and e.payload is not null
    and e.created_at < now() - interval '30 days';
  get diagnostics v_cleared = row_count;

  delete from cron.job_run_details where end_time < now() - interval '7 days';
  return v_cleared;
end;
$$;

-- Only the cron job (as postgres) runs it.
revoke all on function public.run_daily_cleanup()
  from public, anon, authenticated, service_role;

-- Scheduling under the same name replaces the job
-- (20261224103000_email_outbox_cron).
select cron.schedule(
  'cron-run-history-cleanup',
  '17 3 * * *',
  $job$ select public.run_daily_cleanup() $job$
);

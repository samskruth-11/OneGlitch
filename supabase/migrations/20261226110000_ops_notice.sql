-- A daily notice for the person who looks after the system, switched off
-- until an address is set.
--
-- Three things wait in the database for someone to look, and until now
-- nothing told anyone they were there:
--   - payments that matched no order, a second capture, or a wrong amount
--     (unmatched_payment_events with no reviewed_at): money may be behind
--     each one;
--   - emails that failed for good (email_outbox, status 'failed'): a
--     shopper without a receipt or a refund email;
--   - runs of a scheduled job that failed (cron.job_run_details).
-- The notice is one email a day that says how many of each there are.
-- Counts only: no name, address, amount or order.
--
-- The switch: ops_notice_state.send_to. null (as created) means off: nothing
-- below sends or requests anything. To switch it on, set the address:
--   update public.ops_notice_state set send_to = '<address>';
-- and back to null to switch it off.
--
-- A day, in order (while switched on):
--   1. 03:17 UTC (08:47 IST): the daily cleanup job runs. If a notice is due
--      (ops_notice_due: not sent yet today, and at least one count above
--      zero), it asks the email-outbox Edge Function to run, with the same
--      request and token as the minute-by-minute sweep. That sweep only
--      runs while an email is due, so on a quiet day this request is what
--      wakes the function.
--   2. The function, after its sweep, calls claim_ops_notice(). It returns
--      the address, the day (IST) and the counts when a notice is due, and
--      notes the claim; otherwise no row.
--   3. The function sends the email and calls finish_ops_notice(day), which
--      records the day as sent. One notice a day at most.
-- What can go wrong:
--   - The send fails, or the function is down at 03:17: nothing is recorded
--     as sent. Any later sweep that day claims again, but not within an
--     hour of the last claim; failing that, the next day's cleanup asks
--     again. A notice can be late, never doubled (the day is the email's
--     idempotency key too).
--   - The request can't be made at all (the Vault value project_url is
--     missing): the cleanup still does its own work; a warning is raised.
--     That is the one failure this notice can't report: the same missing
--     value stops the sweep, and with it every email, this one included.
--   - Two sweeps claim at once: the row lock makes the second wait, and it
--     then finds the claim just noted and returns nothing.

create table public.ops_notice_state (
  -- One row: the whole notice.
  id boolean primary key default true check (id),
  -- Where the notice goes; null switches it off.
  send_to text check (
    char_length(send_to) <= 254 and send_to ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  -- The last day (IST) a notice was sent.
  last_sent_on date,
  -- When the Edge Function last took a notice to send.
  last_claimed_at timestamptz
);

insert into public.ops_notice_state default values;

alter table public.ops_notice_state enable row level security;

-- Nobody through the API: the functions below are the only way in.
revoke all on public.ops_notice_state from anon, authenticated, service_role;

-- What there is to look at. security definer: it reads cron's run history
-- and tables no API role may read. It returns three numbers.
create function public.ops_notice_counts()
returns table (
  unreviewed_payments integer,
  failed_emails integer,
  failed_jobs integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.unmatched_payment_events u
     where u.reviewed_at is null),
    -- A failed email is mentioned for three days, then drops out: there is
    -- no "reviewed" mark on it to wait for.
    (select count(*)::integer from public.email_outbox e
     where e.status = 'failed' and e.created_at > now() - interval '3 days'),
    (select count(*)::integer from cron.job_run_details r
     where r.status = 'failed' and r.end_time > now() - interval '1 day');
$$;

-- Is a notice due: switched on, not sent yet today (IST), something to say?
create function public.ops_notice_due()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from public.ops_notice_state s
      where s.id and s.send_to is not null
        and (s.last_sent_on is null
             or s.last_sent_on < (now() at time zone 'Asia/Kolkata')::date))
    and (select c.unreviewed_payments + c.failed_emails + c.failed_jobs > 0
         from public.ops_notice_counts() c);
$$;

-- Step 2: the notice to send now, or no row. Notes the claim, so another
-- sweep in the next hour doesn't send a second one while this one is on
-- its way.
create function public.claim_ops_notice()
returns table (
  send_to text,
  notice_date date,
  unreviewed_payments integer,
  failed_emails integer,
  failed_jobs integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state public.ops_notice_state;
  v_counts record;
begin
  select s.* into v_state from public.ops_notice_state s where s.id for update;
  if v_state.last_claimed_at > now() - interval '1 hour'
     or not public.ops_notice_due() then
    return;
  end if;
  select c.* into v_counts from public.ops_notice_counts() c;
  update public.ops_notice_state s set last_claimed_at = now() where s.id;
  return query select
    v_state.send_to,
    (now() at time zone 'Asia/Kolkata')::date,
    v_counts.unreviewed_payments,
    v_counts.failed_emails,
    v_counts.failed_jobs;
end;
$$;

-- Step 3: the notice for that day was sent. Never moves the day back.
create function public.finish_ops_notice(notice_date date)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.ops_notice_state s
  set last_sent_on = finish_ops_notice.notice_date
  where s.id
    and (s.last_sent_on is null
         or s.last_sent_on < finish_ops_notice.notice_date);
$$;

-- Only the Edge Function (service_role) claims and finishes; the other two
-- are called from inside (by the cleanup job as postgres, and by claim).
revoke all on function public.ops_notice_counts()
  from public, anon, authenticated, service_role;
revoke all on function public.ops_notice_due()
  from public, anon, authenticated, service_role;
revoke all on function public.claim_ops_notice()
  from public, anon, authenticated;
revoke all on function public.finish_ops_notice(date)
  from public, anon, authenticated;
grant execute on function public.claim_ops_notice() to service_role;
grant execute on function public.finish_ops_notice(date) to service_role;

-- The daily cleanup (20261224193000_email_payload_retention), plus step 1.
-- Its own work comes first and never depends on the notice: a request that
-- can't be made is a warning, not a failed cleanup.
create or replace function public.run_daily_cleanup()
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

  begin
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets
              where name = 'project_url') || '/functions/v1/email-outbox',
      headers := jsonb_build_object(
        'content-type', 'application/json',
        'x-outbox-token', (select decrypted_secret
                           from vault.decrypted_secrets
                           where name = 'email_outbox_token')),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000)
    where public.ops_notice_due();
  exception when others then
    raise warning 'the daily notice was not requested (%)', sqlstate;
  end;

  return v_cleared;
end;
$$;

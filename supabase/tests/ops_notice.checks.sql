-- Checks for migration 20261226110000_ops_notice. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed. The switch is set by
-- the checks themselves, so they pass whether the notice is on or off.

-- 1. Nobody reaches the state through the API; only the server claims and
-- finishes a notice.
do $$
declare r text;
begin
  assert (select relrowsecurity from pg_class
          where oid = 'public.ops_notice_state'::regclass),
    'RLS is off on ops_notice_state';
  assert (select count(*) = 1 from public.ops_notice_state),
    'ops_notice_state does not hold exactly one row';
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    assert not has_table_privilege(r, 'public.ops_notice_state',
        'select, insert, update, delete, truncate'),
      r || ' can touch ops_notice_state';
    assert not has_function_privilege(r,
        'public.ops_notice_counts()', 'execute'),
      r || ' can read the counts';
    assert not has_function_privilege(r, 'public.ops_notice_due()', 'execute'),
      r || ' can ask whether a notice is due';
  end loop;
  foreach r in array array['anon', 'authenticated'] loop
    assert not has_function_privilege(r,
        'public.claim_ops_notice()', 'execute'), r || ' can claim a notice';
    assert not has_function_privilege(r,
        'public.finish_ops_notice(date)', 'execute'),
      r || ' can finish a notice';
  end loop;
  assert has_function_privilege('service_role',
      'public.claim_ops_notice()', 'execute')
    and has_function_privilege('service_role',
      'public.finish_ops_notice(date)', 'execute'),
    'the server cannot claim or finish a notice';
end $$;

-- Something to report: one payment event nobody has reviewed.
insert into public.webhook_events (event_id, type)
values ('evt_CheckOpsNotice', 'payment.captured');
insert into public.unmatched_payment_events
  (event_id, event_type, reason, razorpay_payment_id, amount_paise)
values ('evt_CheckOpsNotice', 'payment.captured', 'unknown_order',
        'pay_CheckOpsNotice', 4000);

-- 2. Switched off (no address): nothing is due, nothing is claimed, and
-- the daily cleanup asks for nothing.
do $$
declare before bigint;
begin
  update public.ops_notice_state
  set send_to = null, last_sent_on = null, last_claimed_at = null;
  assert not public.ops_notice_due(), 'a notice is due while switched off';
  select count(*) into before from net.http_request_queue;
  perform public.run_daily_cleanup();
  assert (select count(*) from net.http_request_queue) = before,
    'the cleanup asked for a notice while switched off';
end $$;

set local role service_role;
do $$
begin
  assert not exists (select 1 from public.claim_ops_notice()),
    'a notice was claimed while switched off';
end $$;
reset role;

-- 3. An address must look like one.
do $$
begin
  begin
    update public.ops_notice_state set send_to = 'not an address';
    assert false, 'a value that is no address was accepted';
  exception when check_violation then null;
  end;
end $$;

-- 4. Switched on: a notice is due, and the daily cleanup asks the email
-- function to run (one request, sent only if the transaction commits).
do $$
declare before bigint;
begin
  update public.ops_notice_state set send_to = 'ops-check@example.com';
  assert public.ops_notice_due(), 'no notice is due though one event waits';
  select count(*) into before from net.http_request_queue;
  perform public.run_daily_cleanup();
  assert (select count(*) from net.http_request_queue) = before + 1,
    'the cleanup did not ask for the notice';
end $$;

-- 5. The server claims it once: the address, today (IST) and the counts.
-- A second claim within the hour gets nothing.
set local role service_role;
do $$
declare c record;
begin
  select * into c from public.claim_ops_notice();
  assert c.send_to = 'ops-check@example.com', 'the claim has no address';
  assert c.notice_date = (now() at time zone 'Asia/Kolkata')::date,
    'the claim is not for today (IST)';
  assert c.unreviewed_payments >= 1, 'the waiting event was not counted';
  assert c.failed_emails >= 0 and c.failed_jobs >= 0, 'a count is missing';
  assert not exists (select 1 from public.claim_ops_notice()),
    'a second claim within the hour got a notice';
end $$;
reset role;

-- 6. After the hour, an unsent notice can be claimed again; once it is
-- finished, nothing more is due that day, and an older day never moves the
-- record back.
do $$
declare today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  update public.ops_notice_state
  set last_claimed_at = now() - interval '61 minutes';
  assert public.ops_notice_due(), 'an unsent notice stopped being due';
  set local role service_role;
  assert exists (select 1 from public.claim_ops_notice()),
    'an unsent notice could not be claimed again after an hour';
  perform public.finish_ops_notice(today);
  perform public.finish_ops_notice(today - 3);
  reset role;
  assert (select last_sent_on = today from public.ops_notice_state),
    'the sent day was not recorded, or moved back';
  update public.ops_notice_state set last_claimed_at = null;
  assert not public.ops_notice_due(), 'a second notice is due the same day';
  set local role service_role;
  assert not exists (select 1 from public.claim_ops_notice()),
    'a second notice was claimed the same day';
  reset role;
end $$;

-- 7. Nothing to report: no notice, even switched on and not yet sent. A
-- failed email drops out of the count after three days.
do $$
begin
  update public.ops_notice_state
  set last_sent_on = null, last_claimed_at = null;
  update public.unmatched_payment_events set reviewed_at = now()
  where reviewed_at is null;
  update public.email_outbox set created_at = now() - interval '4 days'
  where status = 'failed';
  delete from cron.job_run_details where status = 'failed';
  assert (select unreviewed_payments = 0 and failed_emails = 0
                 and failed_jobs = 0 from public.ops_notice_counts()),
    'something is still counted';
  assert not public.ops_notice_due(), 'a notice is due with nothing to say';
end $$;

select 'ops_notice: all 7 checks passed';

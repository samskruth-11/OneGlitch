-- Checks for migration 20261224193000_email_payload_retention. Run on the
-- hosted database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed. Own orders only.

-- 1. Only the cron job runs the cleanup, and the daily job calls it.
do $$
begin
  assert not has_function_privilege('anon',
    'public.run_daily_cleanup()', 'execute'), 'anon can run the cleanup';
  assert not has_function_privilege('authenticated',
    'public.run_daily_cleanup()', 'execute'), 'members can run the cleanup';
  assert not has_function_privilege('service_role',
    'public.run_daily_cleanup()', 'execute'), 'service_role can run it';
  assert (select command like '%run_daily_cleanup%' from cron.job
          where jobname = 'cron-run-history-cleanup'),
    'the daily job does not run the cleanup';
  assert not exists (select 1 from public.email_outbox
                     where status = 'sent' and payload is not null),
    'a sent email still holds its details';
end $$;

-- Three paid orders with an email: S is sent below; F (old) and G (new)
-- fail.
set local role service_role;

do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  o uuid;
  k text;
begin
  update public.email_sender_state set blocked_until = null, blocked_by = null;
  foreach k in array array['S', 'F', 'G'] loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), shop, 'Retention Check', '9000903005',
            'retention@example.com', 4000)
    returning id into o;
    insert into public.order_items (order_id, product_name, qty,
      unit_price_paise)
    values (o, '{"en": "Milk bread"}', 1, 4000);
    insert into public.deliveries (order_id, shop_id, address)
    values (o, shop, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_CheckRt' || k, 4000);
    perform public.record_razorpay_event('evt_CheckRt' || k,
      'payment.captured', 'order_CheckRt' || k, 'pay_CheckRt' || k, 4000);
    perform set_config('thela.rt' || k, o::text, true);
  end loop;
end $$;

-- 2. Sending clears the details.
do $$
declare c record;
begin
  select * into c from public.claim_emails(10, 'order_CheckRtS', null);
  assert c.payload is not null, 'the claim had no details to send';
  perform public.finish_email(c.id, c.claim_id, 'sent', null, 're_check_rt');
  assert (select status = 'sent' and payload is null
          from public.email_outbox where id = c.id),
    'a sent email kept its details';
end $$;

-- F and G fail; F was queued 31 days ago.
do $$
declare
  c record;
  k text;
begin
  foreach k in array array['F', 'G'] loop
    select * into c from public.claim_emails(10, 'order_CheckRt' || k, null);
    perform public.finish_email(c.id, c.claim_id, 'conflict',
      'invalid_idempotent_request');
  end loop;
  update public.email_outbox set created_at = now() - interval '31 days'
  where order_id = current_setting('thela.rtF')::uuid;
end $$;

reset role;

-- 3–4. The daily cleanup clears a failed email's details after 30 days, and
-- keeps a newer one's.
do $$
begin
  assert public.run_daily_cleanup() >= 1, 'the cleanup cleared nothing';
  assert (select payload is null from public.email_outbox
          where order_id = current_setting('thela.rtF')::uuid),
    'a failed email kept its details after 30 days';
  -- 4.
  assert (select payload is not null from public.email_outbox
          where order_id = current_setting('thela.rtG')::uuid),
    'a recent failed email lost its details';
end $$;

select 'all 4 checks passed' as result;

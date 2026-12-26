-- Checks for migration 20261224192000_email_snapshot. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed. Own orders; the shop's
-- name is changed and put back inside one block.

-- 1. Only service_role queues emails.
do $$
begin
  assert not has_function_privilege('anon',
    'public.queue_email(text, uuid)', 'execute'), 'anon can queue';
  assert not has_function_privilege('authenticated',
    'public.queue_email(text, uuid)', 'execute'), 'authenticated can queue';
  assert has_function_privilege('service_role',
    'public.queue_email(text, uuid)', 'execute'), 'service_role cannot queue';
end $$;

set local role service_role;

-- Two unpaid orders with an email: S is paid below, T is never paid.
do $$
declare
  shop uuid := (select id from public.shops where slug = 'kesari-oven');
  o uuid;
  k text;
begin
  update public.email_sender_state set blocked_until = null, blocked_by = null;
  foreach k in array array['S', 'T'] loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), shop, 'Snapshot Check', '9000903003',
            'snapshot@example.com', 4000)
    returning id into o;
    insert into public.order_items (order_id, product_name, qty,
      unit_price_paise)
    values (o, '{"en": "Milk bread"}', 1, 4000);
    insert into public.deliveries (order_id, shop_id, address)
    values (o, shop, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_CheckSn' || k, 4000);
    perform set_config('thela.sn' || k, o::text, true);
  end loop;
end $$;

-- 2. Paying saves the receipt's details with the row.
do $$
begin
  perform public.record_razorpay_event('evt_CheckSnS1', 'payment.captured',
    'order_CheckSnS', 'pay_CheckSnS1', 4000);
  assert (select payload = public.email_payload('receipt', order_id)
          from public.email_outbox
          where order_id = current_setting('thela.snS')::uuid),
    'the queued row has no snapshot of the receipt';
end $$;

-- 3. The shop is renamed after the email was queued (as the owner would,
-- put back below): the claim still carries the saved name and city.
reset role;
select set_config('thela.snShop',
  (select jsonb_build_object('name', name, 'city', city)::text
   from public.shops where slug = 'kesari-oven'), true);
update public.shops set name = 'Renamed Shop', city = 'Elsewhere'
where slug = 'kesari-oven';
set local role service_role;

do $$
declare
  saved jsonb := current_setting('thela.snShop')::jsonb;
  c record;
begin
  select * into c from public.claim_emails(10, 'order_CheckSnS', null);
  assert c.payload -> 'shop' ->> 'name' = saved ->> 'name'
     and c.payload -> 'shop' ->> 'city' = saved ->> 'city',
    format('the claim rebuilt the email: %s', c.payload -> 'shop');
  perform set_config('thela.snClaim', c.claim_id::text, true);
  perform set_config('thela.snRow', c.id::text, true);
end $$;

reset role;
update public.shops
set name = current_setting('thela.snShop')::jsonb ->> 'name',
    city = current_setting('thela.snShop')::jsonb ->> 'city'
where slug = 'kesari-oven';
set local role service_role;

-- 4. An idempotency conflict fails the email at once, with its reason.
do $$
declare
  row_id uuid := current_setting('thela.snRow')::uuid;
  claim uuid := current_setting('thela.snClaim')::uuid;
begin
  assert public.finish_email(row_id, claim, 'conflict',
    'invalid_idempotent_request') = 'failed', 'a conflict was not final';
  assert (select status = 'failed' and attempts = 1 and claim_id is null
                 and last_error = 'invalid_idempotent_request'
          from public.email_outbox where id = row_id),
    'the conflicted row is not failed with its reason';
  assert public.finish_email(row_id, claim, 'retry') = 'stale',
    'a failed email was finished again';
end $$;

-- 5. A row to send can't be queued without its snapshot.
do $$
begin
  begin
    insert into public.email_outbox (kind, order_id)
    values ('receipt', current_setting('thela.snT')::uuid);
    raise exception 'FAIL: a row to send without its snapshot';
  exception when check_violation then null;
  end;
  -- Nothing to send (an unpaid order) queues nothing.
  perform public.queue_email('receipt', current_setting('thela.snT')::uuid);
  assert not exists (select 1 from public.email_outbox
                     where order_id = current_setting('thela.snT')::uuid),
    'an email with no details was queued';
end $$;

-- 6. A cancel saves the refund's details with its row.
do $$
begin
  update public.deliveries set status = 'cancelled'
  where order_id = current_setting('thela.snS')::uuid;
  assert (select payload ->> 'refundedAt' is not null
                 and payload = public.email_payload('refund', order_id)
          from public.email_outbox
          where order_id = current_setting('thela.snS')::uuid
            and kind = 'refund'),
    'the refund row has no snapshot';
end $$;

reset role;

select 'all 6 checks passed' as result;

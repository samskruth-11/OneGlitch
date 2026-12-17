-- Checks for migration 20261212113000_shop_signal (Step 32b).
-- Run on the hosted database inside a transaction that is always rolled
-- back (npm run db:trial). Each check raises an error when it fails.

-- 1. Nobody calls the trigger function directly; the topic is 'shop:<id>'.
do $$
begin
  assert not has_function_privilege('authenticated',
    'public.signal_shop_changed()', 'execute'), 'authenticated can call the trigger';
  assert not has_function_privilege('service_role',
    'public.signal_shop_changed()', 'execute'), 'service_role can call the trigger';
  assert public.shop_topic('00000000-0000-4000-8000-000000000001') =
    'shop:00000000-0000-4000-8000-000000000001', 'wrong topic';
end $$;

-- A member E of Kesari Oven and a paid-then-packed test order there.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000e', 'member-e@example.com');
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-4000-8000-00000000000e' from public.shops
where slug = 'kesari-oven';
select set_config('thela.kesari',
  (select id::text from public.shops where slug = 'kesari-oven'), true);
select set_config('thela.tulasi',
  (select id::text from public.shops where slug = 'tulasi-kirana'), true);

-- 2. Paying, then moving the delivery, each send one private, empty
--    "changed" message on the shop's topic. As in order_status.checks.sql,
--    with no daily partition yet realtime.send can't store it: then the
--    check proves the changes still went through. The result says which.
set local role service_role;
do $$
declare
  o uuid;
  want_topic text := public.shop_topic(current_setting('thela.kesari')::uuid);
  stored boolean := exists (select 1 from pg_inherits
                            where inhparent = 'realtime.messages'::regclass);
  -- Other checks files in the same trial move Kesari orders too, so count
  -- what this check adds.
  before int := (select count(*) from realtime.messages m
                 where m.topic = want_topic);
  sent int;
begin
  perform set_config('thela.signals', case when stored then 'checked'
    else 'not stored: no partition yet' end, true);
  insert into public.orders (checkout_key, shop_id, customer_name,
    customer_phone, customer_email, total_paise)
  values (gen_random_uuid(), current_setting('thela.kesari')::uuid,
          'Test Customer', '9876543210', 'test@example.com', 4000)
  returning id into o;
  insert into public.order_items (order_id, product_name, qty, unit_price_paise)
  values (o, '{"en": "Milk bread"}', 1, 4000);
  insert into public.deliveries (order_id, shop_id, address)
  values (o, current_setting('thela.kesari')::uuid, '12 Test Road, Hubli 580020');
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_SignalChk', 4000);

  perform public.record_razorpay_event('evt_SignalChk', 'payment.captured',
    'order_SignalChk', 'pay_SignalChk', 4000);
  update public.deliveries set status = 'confirmed' where order_id = o;

  select count(*) - before into sent from realtime.messages m
  where m.topic = want_topic;
  assert sent = case when stored then 2 else 0 end,
    format('%s messages on the shop topic', sent);
  if stored then
    assert not exists (select 1 from realtime.messages m
                       where m.topic = want_topic and not m.private),
      'a shop message is public';
    assert not exists (select 1 from realtime.messages m
                       where m.topic = want_topic and m.payload - 'id' <> '{}'::jsonb),
      'a shop message carries data';
  end if;
  assert (select status from public.deliveries where order_id = o) = 'confirmed',
    'the delivery did not move';
end $$;
reset role;

-- 3. The join policy: E may join Kesari's topic, not Tulasi's; a user
--    who's no member may join neither. Realtime checks a join by reading
--    realtime.messages as the user with realtime.topic set, so the checks
--    ask the policy's question the same way, on a row of each topic.
insert into realtime.messages (topic, extension, event, payload, private)
values
  (public.shop_topic(current_setting('thela.kesari')::uuid), 'broadcast',
   'changed', '{}', true),
  (public.shop_topic(current_setting('thela.tulasi')::uuid), 'broadcast',
   'changed', '{}', true);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000e", "role": "authenticated"}', true);
do $$
begin
  perform set_config('realtime.topic',
    public.shop_topic(current_setting('thela.kesari')::uuid), true);
  assert exists (select 1 from realtime.messages),
    'E may not join Kesari''s topic';
  perform set_config('realtime.topic',
    public.shop_topic(current_setting('thela.tulasi')::uuid), true);
  assert not exists (select 1 from realtime.messages),
    'E may join Tulasi''s topic';
end $$;

select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-0000000000ff", "role": "authenticated"}', true);
do $$
begin
  perform set_config('realtime.topic',
    public.shop_topic(current_setting('thela.kesari')::uuid), true);
  assert not exists (select 1 from realtime.messages),
    'a non-member may join Kesari''s topic';
end $$;

reset role;
select set_config('request.jwt.claims', '', true);
select set_config('realtime.topic', '', true);

select 'shop_signal: all 3 checks passed (signals: '
  || current_setting('thela.signals') || ')' as result;

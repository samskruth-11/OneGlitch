-- Checks for migration 20261211153000_order_status (Step 30a).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.

-- 1. Only service_role may read a status or work out a topic; nobody calls
--    the trigger function directly.
do $$
declare
  f regprocedure;
begin
  foreach f in array array['public.order_status(text)'::regprocedure,
                           'public.order_topic(text)'::regprocedure] loop
    assert not has_function_privilege('anon', f, 'execute'),
      format('anon can call %s', f);
    assert not has_function_privilege('authenticated', f, 'execute'),
      format('authenticated can call %s', f);
    assert has_function_privilege('service_role', f, 'execute'),
      format('service_role cannot call %s', f);
  end loop;
  assert not has_function_privilege('anon',
    'public.signal_order_changed()', 'execute'), 'anon can call the trigger';
  assert not has_function_privilege('authenticated',
    'public.signal_order_changed()', 'execute'), 'authenticated can call the trigger';
  assert not has_function_privilege('service_role',
    'public.signal_order_changed()', 'execute'), 'service_role can call the trigger';
end $$;

-- 2. The topic is 'order:' + sha256 of the token in hex (the server's
--    order-topic.test.ts pins the same value for 'abc').
do $$
begin
  assert public.order_topic('abc') =
    'order:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    format('wrong topic: %s', public.order_topic('abc'));
end $$;

select set_config('thela.shop',
  (select id::text from public.shops where slug = 'kesari-oven'), true);

set local role service_role;

-- A test order as checkout saves it: two lines, an address, a payment.
do $$
declare
  o uuid;
begin
  insert into public.orders (checkout_key, shop_id, customer_name,
    customer_phone, customer_email, total_paise)
  values (gen_random_uuid(), current_setting('thela.shop')::uuid,
          'Test Customer', '9876543210', 'test@example.com', 13000)
  returning id into o;
  insert into public.order_items (order_id, product_name, qty, unit_price_paise)
  values (o, '{"en": "Toor dal"}', 1, 5000),
         (o, '{"en": "Milk bread", "kn": "ಹಾಲು ಬ್ರೆಡ್"}', 2, 4000);
  insert into public.deliveries (order_id, shop_id, address)
  values (o, current_setting('thela.shop')::uuid, '12 Test Road, Hubli 580020');
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_CheckS', 13000);
  perform set_config('thela.token',
    (select view_token from public.orders where id = o), true);
end $$;

-- 3–4. The status has what the page shows and nothing personal; an
--      unknown token gives null.
do $$
declare
  r jsonb := public.order_status(current_setting('thela.token'));
begin
  assert r is not null, 'no status for the test order';
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) =
    array['delivery', 'lines', 'orderId', 'payment', 'placedAt', 'refund',
          'shop', 'totalPaise', 'updatedAt'],
    format('unexpected keys: %s', r);
  assert r -> 'shop' ->> 'slug' = 'kesari-oven', 'wrong shop';
  assert r ->> 'payment' = 'created', 'payment should be created';
  assert r ->> 'delivery' = 'placed', 'delivery should be placed';
  assert (r ->> 'totalPaise')::int = 13000, 'wrong total';
  assert r -> 'lines' = '[
    {"name": {"en": "Milk bread", "kn": "ಹಾಲು ಬ್ರೆಡ್"}, "quantity": 2},
    {"name": {"en": "Toor dal"}, "quantity": 1}
  ]'::jsonb, format('wrong lines: %s', r -> 'lines');

  assert public.order_status('0123456789abcdef0123456789abcdef') is null,
    'a status for a token no order has';
end $$;

-- 5–7. Paying, then moving the delivery, each send one empty public
--      "changed" message on the order's topic; an update that doesn't
--      change a status sends none.
--      realtime.messages is split into daily partitions, which Realtime
--      creates when a browser connects. With none (a project nobody has
--      listened on yet), realtime.send can't store the message and only
--      warns: then these checks prove the other half instead, that the
--      payment and delivery still change. The result line says which ran.
do $$
declare
  want_topic text := public.order_topic(current_setting('thela.token'));
  stored boolean := exists (select 1 from pg_inherits
                            where inhparent = 'realtime.messages'::regclass);
  sent int;
  m realtime.messages;
begin
  perform set_config('thela.signals', case when stored then 'checked'
    else 'not stored: no partition yet' end, true);

  perform public.record_razorpay_event('evt_CheckS1', 'payment.captured',
    'order_CheckS', 'pay_CheckS1', 13000);
  select count(*) into sent from realtime.messages where topic = want_topic;
  assert sent = case when stored then 1 else 0 end,
    format('paying sent %s messages', sent);

  if stored then
    select * into m from realtime.messages where topic = want_topic;
    assert m.event = 'changed', format('wrong event: %s', m.event);
    assert not m.private, 'the message should be public';
    assert m.extension = 'broadcast', format('wrong extension: %s', m.extension);
    -- realtime.send adds an id; nothing else may be in it.
    assert (select array_agg(k) from jsonb_object_keys(m.payload) k) = array['id'],
      format('the message carries data: %s', m.payload);
  end if;

  update public.deliveries d set status = 'confirmed'
  from public.orders o
  where o.id = d.order_id and o.view_token = current_setting('thela.token');
  select count(*) into sent from realtime.messages where topic = want_topic;
  assert sent = case when stored then 2 else 0 end,
    format('moving the delivery: %s messages in all', sent);

  update public.deliveries d set status = 'confirmed', address = d.address
  from public.orders o
  where o.id = d.order_id and o.view_token = current_setting('thela.token');
  select count(*) into sent from realtime.messages where topic = want_topic;
  assert sent = case when stored then 2 else 0 end,
    'an update that changed no status sent a message';

  -- Whatever happened to the signal, the changes themselves went through.
  assert public.order_status(current_setting('thela.token')) ->> 'payment' = 'paid',
    'the status does not show paid';
  assert public.order_status(current_setting('thela.token')) ->> 'delivery'
    = 'confirmed', 'the status does not show confirmed';
end $$;

reset role;

select 'all 7 checks passed (signals: ' || current_setting('thela.signals') || ')'
  as result;

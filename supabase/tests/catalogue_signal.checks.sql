-- Checks for migration 20261214120000_catalogue_signal.
-- Run on the hosted database inside a transaction that is always rolled
-- back (npm run db:trial). Each check raises an error when it fails.
--
-- Realtime checks a join by reading realtime.messages as the joining role
-- with realtime.topic set, and a send by inserting into it; these checks ask
-- the policies the same way, on rows of their own made here.

insert into realtime.messages (topic, extension, event, payload, private)
values
  ('catalogue:kesari-oven', 'broadcast', 'changed', '{}', true),
  ('catalogue:kesari-oven', 'presence', 'sync', '{}', true),
  ('catalogue:no-such-shop-141001', 'broadcast', 'changed', '{}', true),
  ((select public.shop_topic(id) from public.shops where slug = 'kesari-oven'),
   'broadcast', 'changed', '{}', true);
select set_config('thela.kesari_shop_topic',
  (select public.shop_topic(id) from public.shops where slug = 'kesari-oven'),
  true);

-- 1–3. A shopper who isn't signed in (anon).
set local role anon;
do $$
begin
  -- 1. May join a real shop's catalogue topic, for Broadcast only.
  perform set_config('realtime.topic', 'catalogue:kesari-oven', true);
  assert exists (select 1 from realtime.messages where extension = 'broadcast'),
    'anon may not join catalogue:kesari-oven';
  assert not exists (select 1 from realtime.messages where extension = 'presence'),
    'anon may use presence on a catalogue topic';
  -- …and sees only that topic's rows (migration 20261214120500), not the
  --    other rows made above.
  assert not exists (select 1 from realtime.messages
                     where topic <> 'catalogue:kesari-oven'),
    'anon reads rows of other topics';

  -- 2. Not a made-up shop's, nor a shop's private orders topic.
  perform set_config('realtime.topic', 'catalogue:no-such-shop-141001', true);
  assert not exists (select 1 from realtime.messages),
    'anon may join a catalogue topic of no shop';
  perform set_config('realtime.topic',
    current_setting('thela.kesari_shop_topic'), true);
  assert not exists (select 1 from realtime.messages),
    'anon may join a shop''s orders topic';
end $$;

-- 3. May not send on a catalogue topic (no insert policy): only our server
--    can, with the secret key.
do $$
declare
  refused boolean := false;
begin
  perform set_config('realtime.topic', 'catalogue:kesari-oven', true);
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values ('catalogue:kesari-oven', 'broadcast', 'changed', '{}', true);
  exception when insufficient_privilege then
    refused := true;
  end;
  assert refused, 'anon may send on a catalogue topic';
end $$;
reset role;

-- 4. A signed-in user who's no member of the shop (an owner of another
--    shop browsing it) may join too, and may not send.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-000000141001", "role": "authenticated"}', true);
do $$
declare
  refused boolean := false;
begin
  perform set_config('realtime.topic', 'catalogue:kesari-oven', true);
  assert exists (select 1 from realtime.messages where extension = 'broadcast'),
    'a signed-in user may not join catalogue:kesari-oven';
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values ('catalogue:kesari-oven', 'broadcast', 'changed', '{}', true);
  exception when insufficient_privilege then
    refused := true;
  end;
  assert refused, 'a signed-in user may send on a catalogue topic';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('realtime.topic', '', true);

select 'catalogue_signal: all 4 checks passed' as result;

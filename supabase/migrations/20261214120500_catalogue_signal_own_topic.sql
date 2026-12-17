-- Review hardening for migration 20261214120000_catalogue_signal.
--
-- The policy there asked only about the topic being joined
-- (realtime.topic()), so a reader with that setting could see every
-- Broadcast row in realtime.messages, whatever its own topic. Realtime
-- checks a join by reading, as the visitor, the row it puts in place for
-- the joined topic, so also requiring the row's own topic to be the joined
-- one keeps every join working and narrows what the policy lets anyone
-- read to that topic's rows, which carry nothing ({}).
--
-- Not changed: the shop members' policy (migration shop_signal) has the
-- same shape; it belongs to the orders board and is left as it is.

drop policy "Anyone receives catalogue signals" on realtime.messages;

create policy "Anyone receives catalogue signals"
  on realtime.messages
  for select
  to anon, authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and realtime.messages.topic = (select realtime.topic())
    and (select realtime.topic()) like 'catalogue:%'
    -- The slug after the 10-character prefix, looked up by the unique
    -- index on shops.slug (anon may read shops: the public catalogue).
    and exists (
      select 1
      from public.shops s
      where s.slug = substr((select realtime.topic()), 11)
    )
  );

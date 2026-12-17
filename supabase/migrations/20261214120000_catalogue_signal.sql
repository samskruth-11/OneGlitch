-- Keep open shop pages current (14 Dec 2026).
--
-- What happens, in order:
--   1. The owner saves a product; the catalogue webhook (migration
--      20261207123319_catalogue_webhook) tells our app, which expires the
--      shop's cached catalogue.
--   2. Only then does the app send an empty "changed" Broadcast on the
--      private topic 'catalogue:<shop slug>', through Realtime's HTTP API
--      with the secret key (src/features/catalog-live/server/).
--   3. Every open page of that shop has joined that topic as a private
--      channel; on "changed" it renders itself again from the fresh cache.
--
-- Why private when anyone may listen: on a public channel anyone with the
-- publishable key can also *send*, so one script could make every open
-- shop page reload at once, again and again. A private channel checks
-- realtime.messages' policies instead: the policy below lets everyone
-- (anon and signed-in) *join* a catalogue topic, and there's no insert
-- policy, so nobody but the secret key (which bypasses RLS) can send.
-- The message carries nothing, so letting anyone read it gives nothing away.
--
-- Realtime checks a join by reading realtime.messages as the joining role
-- with realtime.topic() set to the topic (Supabase's Realtime Authorization
-- docs). The topic is checked against real shops, so nobody can join a
-- made-up 'catalogue:' topic.
-- What can go wrong: Realtime caches the policy per connection, so a shop
-- added later is joinable on the next connection (a page load), not before.

create policy "Anyone receives catalogue signals"
  on realtime.messages
  for select
  to anon, authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) like 'catalogue:%'
    -- The slug after the 10-character prefix, looked up by the unique
    -- index on shops.slug (anon may read shops: the public catalogue).
    and exists (
      select 1
      from public.shops s
      where s.slug = substr((select realtime.topic()), 11)
    )
  );

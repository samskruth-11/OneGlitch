-- Step 32b: keep an open orders board live.
--
-- The same "ping, then ask again" design as the order page (Step 30a), but
-- private, because a shop's activity is its own business:
--   1. When an order's payment or delivery status changes, the trigger
--      below sends an empty "changed" Broadcast on the topic
--      'shop:<shop id>', marked private.
--   2. The board joins that topic as a private channel. Realtime lets a
--      signed-in user join only if the policy below says they're a member
--      of that shop (checked on join, and again when their token changes).
--   3. On "changed", the board asks the database for its list again,
--      through RLS (Step 32a), so the message itself carries nothing.
-- A private broadcast only reaches private channels (Supabase's Broadcast
-- docs), so nobody can listen in on a public channel of the same name.
-- What can go wrong: realtime.send only warns on failure (e.g. no daily
-- partition yet, before anyone has connected), so a lost ping never undoes
-- a payment or status change; the board also refreshes when the tab comes
-- back into view and every 30 s while the connection is down.

create function public.shop_topic(shop_id uuid)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select 'shop:' || shop_id::text;
$$;

-- security definer for the same reason as signal_order_changed: members
-- (no insert policy on realtime.messages) change deliveries.
create function public.signal_shop_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    '{}'::jsonb,
    'changed',
    (select public.shop_topic(o.shop_id)
     from public.orders o
     where o.id = new.order_id),
    true
  );
  return null;
end;
$$;

create trigger payments_signal_shop_changed
  after update of status on public.payments
  for each row
  when (old.status is distinct from new.status)
  execute function public.signal_shop_changed();

create trigger deliveries_signal_shop_changed
  after update of status on public.deliveries
  for each row
  when (old.status is distinct from new.status)
  execute function public.signal_shop_changed();

revoke all on function public.signal_shop_changed()
  from public, anon, authenticated, service_role;
revoke all on function public.shop_topic(uuid) from public, anon;
grant execute on function public.shop_topic(uuid) to authenticated, service_role;

-- Who may join a shop's private topic: its members, for Broadcast only.
create policy "Members receive their shops' signals"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) in (
      select public.shop_topic(m.shop_id)
      from public.shop_members m
      where m.user_id = (select auth.uid())
    )
  );

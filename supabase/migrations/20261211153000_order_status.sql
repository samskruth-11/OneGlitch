-- Step 30a: what the order status page reads, and its "something changed"
-- signal.
--
-- The flow (the order page, Steps 30b–30f):
--   1. The shopper opens the order's link, which carries its view_token. Our
--      server calls order_status(view_token) and renders the status.
--   2. The page listens on a public Realtime Broadcast topic,
--      order_topic(view_token) = 'order:' || sha256(view_token) in hex. The
--      server works the topic out and hands it to the page.
--   3. When the payment's status or the delivery's status changes, the
--      triggers below send an empty "changed" message on that topic.
--   4. The page asks our server for the status again (step 1).
--
-- Why an empty message: anon may not read the order tables, and anyone with
-- the public key who knows a public topic's name can join it and send on it.
-- The message carries nothing, so a faked one only makes the page ask again,
-- and the answer still needs the view_token.
-- Why a hash of the token as the topic: Realtime keeps database messages in
-- realtime.messages for 72 hours. The link's key shouldn't be stored there.
-- What can go wrong: realtime.send catches its own errors and only raises a
-- warning (its live definition, read 11 Dec 2026), so a lost signal never
-- undoes a payment or a status change. The page also asks again when the
-- shopper comes back to the tab, and every 30 s while it isn't connected.

-- The topic for an order's link. The server computes the same value
-- (src/features/orders/order-topic.ts); a check below pins both to sha256.
create function public.order_topic(view_token text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select 'order:' || encode(extensions.digest(view_token, 'sha256'), 'hex');
$$;

-- What the order page shows, or null when no order has this token. No name,
-- phone, email or address: the link can be forwarded, and the page doesn't
-- need them. Line names keep every language (the page picks one).
create function public.order_status(view_token text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'orderId', o.id,
    'shop', jsonb_build_object('slug', s.slug, 'name', s.name),
    'placedAt', o.created_at,
    'totalPaise', o.total_paise,
    -- null if the payment never started (no payments row).
    'payment', p.status,
    'delivery', d.status,
    -- When the status last moved: greatest() skips nulls.
    'updatedAt', greatest(o.created_at, p.paid_at, d.updated_at),
    'lines', (
      select coalesce(jsonb_agg(
               jsonb_build_object('name', i.product_name, 'quantity', i.qty)
               order by i.product_name ->> 'en', i.id), '[]'::jsonb)
      from public.order_items i
      where i.order_id = o.id
    )
  )
  from public.orders o
  join public.shops s on s.id = o.shop_id
  join public.deliveries d on d.order_id = o.id
  left join public.payments p on p.order_id = o.id
  where o.view_token = order_status.view_token;
$$;

-- The signal. security definer: in Day 6 shop members (authenticated, no
-- RLS bypass) change deliveries, and realtime.messages has no insert policy
-- for them; the function's owner (postgres) may insert. It reads one
-- column of one order and writes nothing else.
create function public.signal_order_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    '{}'::jsonb,
    'changed',
    (select public.order_topic(o.view_token)
     from public.orders o
     where o.id = new.order_id),
    false
  );
  return null;
end;
$$;

create trigger payments_signal_order_changed
  after update of status on public.payments
  for each row
  when (old.status is distinct from new.status)
  execute function public.signal_order_changed();

create trigger deliveries_signal_order_changed
  after update of status on public.deliveries
  for each row
  when (old.status is distinct from new.status)
  execute function public.signal_order_changed();

-- Grants: the server (service_role) reads the status; nobody calls the
-- trigger function directly. order_topic is harmless (a hash) but only the
-- server and the trigger need it.
revoke all on function
  public.order_topic(text),
  public.order_status(text),
  public.signal_order_changed()
  from public, anon, authenticated;

grant execute on function
  public.order_topic(text),
  public.order_status(text)
  to service_role;

revoke all on function public.signal_order_changed() from service_role;

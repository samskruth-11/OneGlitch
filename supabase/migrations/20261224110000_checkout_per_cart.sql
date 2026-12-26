-- 24 Dec 2026: one open checkout per cart, held by the database.
--
-- Until now the browser decided when a cart's checkout could be replaced:
-- a changed cart got a new checkout key, a new order and a new Razorpay
-- order, after a check that could miss a payment window still open in
-- another tab. Now the database keeps, for each cart, its one open order
-- (its checkout), and an order is only replaced once nothing paid on it
-- can still land. This migration adds what that needs; the function that
-- uses it is place_order (next migration).
--
--   orders.cart_key   the browser's key for the cart (one per shop and
--                     browser, kept until the cart's order is paid). Many
--                     orders can share it over time; one at a time is open.
--   orders.closed_at  set when the order stops being its cart's checkout
--                     (replaced by a newer one, or paid and done with).
--   payment_windows   each time the server hands a Razorpay order to a
--                     browser to open the payment window: until when it
--                     can be open, and when the browser said it closed.
--
-- Why the windows: a payment can only start in an open payment window.
-- The window is opened with Razorpay Checkout's `timeout` (the server's
-- number of seconds), and the page reports when the shopper closes it. So
-- the database knows when no window can be open on an order, and from
-- then on only payments Razorpay already has could still land. Razorpay
-- orders made since this change auto-capture only within 12 minutes of a
-- payment's start (capture_options, src/features/payments/server/
-- razorpay.ts); a later authorisation is refunded by Razorpay, never kept.
-- So 15 minutes after the last window closed nothing more can be captured.
--
-- checkout_flight(order) says which of these an order is in:
--   paid         its payment was captured (payments.status = 'paid')
--   none         nothing can be paid on it any more: safe to replace
--   window_open  a payment window may be open on it now: wait
--   maybe        a window closed in the last 15 minutes, or it is an
--                order from before this change with a Razorpay order made
--                in the last 3 days (Razorpay's default capture window):
--                ask Razorpay what it has before replacing it
--
-- Orders made before this change (and by the old create_order, which the
-- deployed app calls until its new code is live) are each their own cart:
-- a trigger copies checkout_key into cart_key. place_order makes a new id
-- for checkout_key, so `checkout_key = cart_key` marks an older order.

alter table public.orders
  add column cart_key uuid,
  add column closed_at timestamptz;

update public.orders set cart_key = checkout_key;

-- Orders that can't take a payment any more are closed now, so the checks
-- below don't ask Razorpay about every old order: paid ones, ones that
-- never got a Razorpay order, and ones whose Razorpay order is older than
-- its capture window.
update public.orders o
set closed_at = now()
where exists (select 1 from public.payments p
              where p.order_id = o.id and p.status = 'paid')
   or not exists (select 1 from public.payments p
                  where p.order_id = o.id and p.created_at > now() - interval '3 days');

alter table public.orders alter column cart_key set not null;

create function public.default_cart_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cart_key := coalesce(new.cart_key, new.checkout_key);
  return new;
end;
$$;

revoke all on function public.default_cart_key()
  from public, anon, authenticated, service_role;

create trigger orders_default_cart_key
  before insert on public.orders
  for each row execute function public.default_cart_key();

-- The rule itself: one open order per cart.
create unique index orders_open_per_cart
  on public.orders (cart_key) where closed_at is null;

-- One shop's open orders for a phone number (place_order's second rule:
-- a cart whose key couldn't be saved in one tab has a second key).
create index orders_open_by_phone
  on public.orders (shop_id, customer_phone) where closed_at is null;

-- Closing is the one change to an order after it's placed.
grant update (closed_at) on public.orders to service_role;

-- Payment windows -------------------------------------------------------------

create table public.payment_windows (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  opened_at timestamptz not null default now(),
  open_until timestamptz not null,
  released_at timestamptz,
  check (open_until > opened_at),
  check (released_at is null or released_at >= opened_at)
);

alter table public.payment_windows enable row level security;

create index payment_windows_order_id_idx
  on public.payment_windows (order_id, open_until desc);

revoke all on public.payment_windows from anon, authenticated, service_role;
grant select, insert on public.payment_windows to service_role;
grant update (released_at) on public.payment_windows to service_role;

-- What can still happen on an order (see the top of this file).
create function public.checkout_flight(order_id uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when exists (select 1 from public.payments p
                 where p.order_id = checkout_flight.order_id
                   and p.status = 'paid') then 'paid'
    when not exists (select 1 from public.payments p
                     where p.order_id = checkout_flight.order_id) then 'none'
    when exists (select 1 from public.payment_windows w
                 where w.order_id = checkout_flight.order_id
                   and w.released_at is null
                   and w.open_until > now()) then 'window_open'
    when exists (select 1 from public.payment_windows w
                 where w.order_id = checkout_flight.order_id
                   and coalesce(w.released_at, w.open_until)
                       > now() - interval '15 minutes') then 'maybe'
    when exists (select 1 from public.orders o
                 join public.payments p on p.order_id = o.id
                 where o.id = checkout_flight.order_id
                   and o.checkout_key = o.cart_key
                   and p.created_at > now() - interval '3 days') then 'maybe'
    else 'none'
  end;
$$;

-- A window handed to a browser, for `seconds` plus a minute's grace (the
-- page loads Razorpay's script and its clock may lag). Only on an open,
-- unpaid order: the row lock waits for a close_checkout in progress, so a
-- window is never handed out on an order that's just been replaced.
-- Answers the window's id, or null (closed or paid: start again).
create function public.open_payment_window(order_id uuid, seconds integer)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if seconds is null or seconds not between 60 and 1800 then
    raise exception 'bad_window_length';
  end if;
  perform 1 from public.orders o
  where o.id = open_payment_window.order_id and o.closed_at is null
  for update;
  if not found or public.checkout_flight(open_payment_window.order_id) = 'paid'
  then
    return null;
  end if;
  insert into public.payment_windows (order_id, open_until)
  values (open_payment_window.order_id,
          now() + make_interval(secs => seconds + 60))
  returning id into v_id;
  return v_id;
end;
$$;

-- The page says the shopper closed the window. Only the browser it was
-- handed to knows the id (random). True if it was open.
create function public.close_payment_window(window_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with closed as (
    update public.payment_windows w
    set released_at = now()
    where w.id = close_payment_window.window_id
      and w.released_at is null
      and w.open_until > now()
    returning 1
  )
  select exists (select 1 from closed);
$$;

-- Closes an order once the server has made sure (with Razorpay) that
-- nothing on it can be paid. Refuses if a window was opened meanwhile or
-- it's been paid. True when the order is closed (now or already).
create function public.close_checkout(order_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_closed timestamptz;
begin
  select o.closed_at into v_closed
  from public.orders o
  where o.id = close_checkout.order_id
  for update;
  if not found then
    return false;
  end if;
  if v_closed is not null then
    return true;
  end if;
  if public.checkout_flight(close_checkout.order_id)
     in ('paid', 'window_open') then
    return false;
  end if;
  update public.orders o set closed_at = now()
  where o.id = close_checkout.order_id;
  return true;
end;
$$;

revoke all on function
  public.checkout_flight(uuid),
  public.open_payment_window(uuid, integer),
  public.close_payment_window(uuid),
  public.close_checkout(uuid)
  from public, anon, authenticated;
grant execute on function
  public.checkout_flight(uuid),
  public.open_payment_window(uuid, integer),
  public.close_payment_window(uuid),
  public.close_checkout(uuid)
  to service_role;

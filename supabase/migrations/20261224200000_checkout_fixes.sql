-- 24 Dec 2026: four fixes to one checkout per cart (migrations
-- checkout_per_cart and place_order), from a review of the change.
--
-- 1. A paid order stays its cart's checkout. place_order closed the cart's
--    paid order when a different request came, and said 'already_paid'
--    once. If that answer was lost (a dropped connection, a lookup that
--    failed), the next tap found no open order and placed a second order
--    for the whole cart: a second payment. Now a paid order is never closed
--    here: every different request on that cart key hears 'already_paid'
--    again, until the browser starts a new key (it does on that answer).
--
-- 2. Any order with a Razorpay order is asked about before it's replaced.
--    checkout_flight said 'none' 15 minutes after the last payment window,
--    unless the webhook had already marked the payment paid. Razorpay
--    retries a webhook for up to a day, so a capture the webhook hadn't
--    delivered yet could be replaced and paid again. Now 'none' only when
--    no Razorpay order was ever made; any other unpaid order is 'maybe'
--    (the server asks Razorpay), however old. That also covers a window
--    that outlived its time in a paused background tab: Razorpay orders
--    don't expire.
--
-- 3. Razorpay orders made before the 12-minute capture window.
--    payments.capture_minutes records the capture window an order was made
--    with (null: Razorpay's default, up to 3 days, for orders made before).
--    The server judges such an order's payments by that window. And an
--    order whose Razorpay order has no short window is never resumed: it's
--    replaced (after asking Razorpay), so new payments always go to a
--    Razorpay order with the 12-minute window.
--
-- 4. Another cart's order is never shown. For the shop's other open orders
--    with this phone number (other cart keys: another device, or a tab
--    whose key couldn't be saved), place_order no longer answers
--    'already_paid' with that order's page token: a phone number is easy
--    to know. While such an order may still have a payment in flight the
--    answer is 'phone_busy', with no details; paid ones are left alone (they
--    are their own cart's checkout, rule 1); others are closed. Reconciling
--    says whose cart it is (own_cart), so the server treats a captured
--    payment on another cart's order as that cart's business, not this one.
--
-- place_order's answer gains own_cart and capture_minutes, so the function
-- is dropped and made again (same arguments); grants as before.

alter table public.payments
  add column capture_minutes integer
    check (capture_minutes between 12 and 7200);

comment on column public.payments.capture_minutes is
  'The capture window the Razorpay order was made with, in minutes; null for orders made before (Razorpay''s default, up to 3 days).';

-- Rule 2.
create or replace function public.checkout_flight(order_id uuid)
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
    else 'maybe'
  end;
$$;

drop function public.place_order(uuid, text, text, text, text, text, jsonb);

create function public.place_order(
  cart_key uuid,
  shop_slug text,
  customer_name text,
  customer_phone text,
  customer_email text,
  delivery_address text,
  lines jsonb
)
returns table (
  outcome text,
  order_id uuid,
  view_token text,
  total_paise integer,
  razorpay_order_id text,
  same_phone boolean,
  own_cart boolean,
  capture_minutes integer
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_shop_id uuid;
  v_order public.orders;
  v_flight text;
  v_same boolean;
  v_priced jsonb;
  v_bad text[];
  v_total bigint;
begin
  if place_order.customer_email is null then
    raise exception 'missing_email';
  end if;
  select s.id into v_shop_id from public.shops s where s.slug = shop_slug;
  if v_shop_id is null then
    raise exception 'unknown_shop';
  end if;
  if jsonb_typeof(lines) is distinct from 'array'
     or jsonb_array_length(lines) = 0 then
    raise exception 'empty_cart';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('cart:' || place_order.cart_key::text, 0));
  perform pg_advisory_xact_lock(
    hashtextextended('phone:' || v_shop_id::text || ':'
                     || place_order.customer_phone, 0));

  -- 1. The cart's open order.
  select o.* into v_order
  from public.orders o
  where o.cart_key = place_order.cart_key and o.closed_at is null
  for update;
  if found then
    v_same := v_order.shop_id = v_shop_id
      and v_order.customer_name = place_order.customer_name
      and v_order.customer_phone = place_order.customer_phone
      and v_order.customer_email = place_order.customer_email
      and (select d.address from public.deliveries d
           where d.order_id = v_order.id) = delivery_address
      and (select jsonb_agg(jsonb_build_array(i.product_id, i.qty)
                            order by i.product_id)
           from public.order_items i where i.order_id = v_order.id)
        = (select jsonb_agg(jsonb_build_array(l.product_id, l.quantity)
                            order by l.product_id)
           from jsonb_to_recordset(lines) as l (product_id uuid, quantity integer));
    v_flight := public.checkout_flight(v_order.id);

    if v_flight = 'paid' then
      -- Rule 1: never closed here, so the answer can be heard again.
      return query select
        case when v_same is true then 'paid' else 'already_paid' end,
        v_order.id,
        case when v_same is true
               or v_order.customer_phone = place_order.customer_phone
             then v_order.view_token end,
        case when v_same is true then v_order.total_paise end,
        null::text,
        v_order.customer_phone = place_order.customer_phone,
        true,
        null::integer;
      return;
    end if;

    if v_same is true
       and v_order.created_at > now() - interval '1 hour'
       and not exists (
         select 1
         from public.order_items i
         left join public.products p on p.id = i.product_id
         where i.order_id = v_order.id
           and (p.id is null or p.shop_id <> v_shop_id or not p.in_stock
                or p.price_paise <> i.unit_price_paise))
       -- Rule 3: not on a Razorpay order made without the short window.
       and not exists (
         select 1 from public.payments p
         where p.order_id = v_order.id and p.capture_minutes is null) then
      return query select 'resumed'::text, v_order.id, v_order.view_token,
        v_order.total_paise, null::text, true, true, null::integer;
      return;
    end if;

    if v_flight = 'window_open' then
      return query select 'in_progress'::text, v_order.id, null::text,
        null::integer, null::text,
        v_order.customer_phone = place_order.customer_phone, true,
        null::integer;
      return;
    end if;
    if v_flight = 'maybe' then
      return query select 'reconcile'::text, v_order.id, null::text,
        null::integer, p.razorpay_order_id,
        v_order.customer_phone = place_order.customer_phone, true,
        p.capture_minutes
      from public.payments p where p.order_id = v_order.id;
      return;
    end if;
    update public.orders o set closed_at = now() where o.id = v_order.id;
  end if;

  -- 2. The shop's open, unpaid orders for this phone from other carts
  -- (rule 4). Paid ones are their own cart's checkout: left alone.
  for v_order in
    select o.* from public.orders o
    where o.shop_id = v_shop_id
      and o.customer_phone = place_order.customer_phone
      and o.closed_at is null
      and o.cart_key <> place_order.cart_key
      and not exists (select 1 from public.payments p
                      where p.order_id = o.id and p.status = 'paid')
    order by o.created_at desc
    limit 20
    for update
  loop
    v_flight := public.checkout_flight(v_order.id);
    if v_flight = 'window_open' then
      return query select 'phone_busy'::text, null::uuid, null::text,
        null::integer, null::text, true, false, null::integer;
      return;
    end if;
    if v_flight = 'maybe' then
      return query select 'reconcile'::text, v_order.id, null::text,
        null::integer, p.razorpay_order_id, true, false, p.capture_minutes
      from public.payments p where p.order_id = v_order.id;
      return;
    end if;
    update public.orders o set closed_at = now() where o.id = v_order.id;
  end loop;

  -- 3. A new order. The catalogue is read once (v_priced); every check
  -- and insert below uses that copy, so a price edit can't land between.
  select jsonb_agg(jsonb_build_object(
           'product_id', l.product_id, 'quantity', l.quantity,
           'found', p.id is not null, 'name', p.name,
           'price_paise', p.price_paise, 'in_stock', p.in_stock))
    into v_priced
  from jsonb_to_recordset(lines) as l (product_id uuid, quantity integer)
  left join public.products p
    on p.shop_id = v_shop_id and p.id = l.product_id;

  select array_agg(x.product_id::text order by x.product_id) into v_bad
  from jsonb_to_recordset(v_priced) as x (product_id uuid, found boolean)
  where not x.found;
  if v_bad is not null then
    raise exception 'unknown_product'
      using detail = array_to_string(v_bad, ',');
  end if;

  select array_agg(x.product_id::text order by x.product_id) into v_bad
  from jsonb_to_recordset(v_priced) as x (product_id uuid, in_stock boolean)
  where not x.in_stock;
  if v_bad is not null then
    raise exception 'sold_out' using detail = array_to_string(v_bad, ',');
  end if;

  select sum(x.price_paise::bigint * x.quantity) into v_total
  from jsonb_to_recordset(v_priced)
    as x (price_paise integer, quantity integer);
  if v_total > 2147483647 then
    raise exception 'total_too_large';
  end if;

  insert into public.orders
    (checkout_key, cart_key, shop_id, customer_name, customer_phone,
     customer_email, total_paise)
  values
    (gen_random_uuid(), place_order.cart_key, v_shop_id,
     place_order.customer_name, place_order.customer_phone,
     place_order.customer_email, v_total)
  returning * into v_order;

  -- Quantities outside 1-20 are refused by the table's CHECK.
  insert into public.order_items
    (order_id, product_id, product_name, qty, unit_price_paise)
  select v_order.id, x.product_id, x.name, x.quantity, x.price_paise
  from jsonb_to_recordset(v_priced)
    as x (product_id uuid, name jsonb, quantity integer, price_paise integer);

  insert into public.deliveries (order_id, shop_id, address)
  values (v_order.id, v_shop_id, delivery_address);

  return query select 'placed'::text, v_order.id, v_order.view_token,
    v_order.total_paise, null::text, true, true, null::integer;
end;
$$;

revoke all on function
  public.place_order(uuid, text, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.place_order(uuid, text, text, text, text, text, jsonb)
  to service_role;

-- 24 Dec 2026: two ways one checkout per cart could hold a shopper up for
-- good (a second review of the change).
--
-- 1. 'maybe' runs out. checkout_flight said 'maybe' (ask Razorpay before
--    replacing) for any unpaid order with a Razorpay order, however old, so
--    an order Razorpay could never be asked about (or that the webhook never
--    marked paid) held its cart, and its phone at that shop, for ever. Now
--    'maybe' lasts until the order's capture window has passed since a
--    payment could last have started (the end of its last payment window,
--    or its Razorpay order's creation), plus 24 hours for Razorpay's webhook
--    retries; after that nothing on it can still be captured or reported,
--    and it's 'none'. The capture window is payments.capture_minutes, or
--    Razorpay's default of 3 days for Razorpay orders made before ours.
--
-- 2. place_order can skip orders the server has already looked at. Another
--    cart's order that Razorpay reports captured (the webhook not landed
--    yet) can take no more money, and it isn't this cart's to close (rule
--    1 of migration checkout_fixes: a paid order stays its own cart's
--    checkout). The server passes such orders in skip_order_ids, and
--    place_order goes past them instead of answering 'reconcile' again.
--    Most often this is the shopper's own earlier order: after paying, the
--    page starts a new key, so its next order is "another cart".
--
-- place_order gains an argument (with a default, so callers without it
-- keep working), so it is dropped and made again; grants as before.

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
    when exists (
      select 1 from public.payments p
      where p.order_id = checkout_flight.order_id
        and greatest(
              p.created_at,
              (select max(coalesce(w.released_at, w.open_until))
               from public.payment_windows w
               where w.order_id = p.order_id))
            > now()
              - coalesce(make_interval(mins => p.capture_minutes),
                         interval '3 days')
              - interval '24 hours') then 'maybe'
    else 'none'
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
  lines jsonb,
  skip_order_ids uuid[] default '{}'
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
      and o.id <> all (coalesce(place_order.skip_order_ids, '{}'))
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
  public.place_order(uuid, text, text, text, text, text, jsonb, uuid[])
  from public, anon, authenticated;
grant execute on function
  public.place_order(uuid, text, text, text, text, text, jsonb, uuid[])
  to service_role;

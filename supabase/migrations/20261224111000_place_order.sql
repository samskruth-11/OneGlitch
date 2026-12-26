-- 24 Dec 2026: place_order, the order function for one checkout per cart.
--
-- It replaces create_order for the new checkout code (create_order stays
-- until that code is deployed, then a later migration drops it). Changes:
--
-- 1. Products by id. A cart names each product by its id, never its
--    slug: a slug is the product's address and can be changed, or given
--    to another product, between adding to the cart and paying.
-- 2. The cart's open order (migration checkout_per_cart) is the checkout:
--      same request, paid           → 'paid' (the page shows it paid)
--      same request, still payable  → 'resumed' (the same order again)
--      anything else                → it is replaced, but only when
--                                     nothing on it can still be paid:
--        a payment window may be open  → 'in_progress' (wait)
--        a window closed lately        → 'reconcile' (the server asks
--                                        Razorpay, then close_checkout)
--        paid                          → closed, 'already_paid'
--        nothing can land              → closed here, then a new order
--    "Same request" is the same shop, the same details (name, phone,
--    email, address) and the same set of products and quantities, compared
--    whole by product id: an order whose product was deleted since (its
--    line's product_id is now null) is never the same, so it can't be
--    resumed at its old total without that product.
--    "Still payable" is as before: under an hour old, every product still
--    sold, in stock, at the price the order holds.
-- 3. The same for the shop's other open orders for this phone number,
--    from other carts: a tab whose key couldn't be saved has a key of its
--    own, and the database is where the two meet.
-- 4. An outcome row instead of a raised refusal: a raise would undo the
--    closes made on the way. Refusals about the request itself (unknown
--    shop, unknown or sold-out products, an empty cart, a total too large)
--    still raise: nothing has been decided then that must be kept.
-- 5. What the earlier order's page token is given for. 'already_paid'
--    carries the paid order's view token only when the request has the
--    phone number that order was placed with (`same_phone`); 'reconcile'
--    says whether it does, so the server only hands that order's page and
--    items to its own customer, never to whoever holds the browser's key.
--
-- Calls for one cart wait for each other (an advisory lock on the key),
-- and so do calls for one shop and phone, so two taps or two tabs can't
-- both decide the cart has no checkout and make two.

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
  same_phone boolean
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
      if v_same is true then
        return query select 'paid'::text, v_order.id, v_order.view_token,
          v_order.total_paise, null::text, true;
        return;
      end if;
      update public.orders o set closed_at = now() where o.id = v_order.id;
      return query select 'already_paid'::text, v_order.id,
        case when v_order.customer_phone = place_order.customer_phone
             then v_order.view_token end,
        null::integer, null::text,
        v_order.customer_phone = place_order.customer_phone;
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
                or p.price_paise <> i.unit_price_paise)) then
      return query select 'resumed'::text, v_order.id, v_order.view_token,
        v_order.total_paise, null::text, true;
      return;
    end if;

    if v_flight = 'window_open' then
      return query select 'in_progress'::text, v_order.id, null::text,
        null::integer, null::text,
        v_order.customer_phone = place_order.customer_phone;
      return;
    end if;
    if v_flight = 'maybe' then
      return query select 'reconcile'::text, v_order.id, null::text,
        null::integer,
        (select p.razorpay_order_id from public.payments p
         where p.order_id = v_order.id),
        v_order.customer_phone = place_order.customer_phone;
      return;
    end if;
    update public.orders o set closed_at = now() where o.id = v_order.id;
  end if;

  -- 2. The shop's open orders for this phone from other carts.
  for v_order in
    select o.* from public.orders o
    where o.shop_id = v_shop_id
      and o.customer_phone = place_order.customer_phone
      and o.closed_at is null
      and o.cart_key <> place_order.cart_key
    order by o.created_at desc
    limit 20
    for update
  loop
    v_flight := public.checkout_flight(v_order.id);
    if v_flight = 'window_open' then
      return query select 'in_progress'::text, v_order.id, null::text,
        null::integer, null::text, true;
      return;
    end if;
    if v_flight = 'maybe' then
      return query select 'reconcile'::text, v_order.id, null::text,
        null::integer,
        (select p.razorpay_order_id from public.payments p
         where p.order_id = v_order.id),
        true;
      return;
    end if;
    update public.orders o set closed_at = now() where o.id = v_order.id;
    -- Paid in the last few minutes from another tab of this shopper: say
    -- so once instead of taking a second payment for the same cart.
    if v_flight = 'paid' and exists (
         select 1 from public.payment_windows w
         where w.order_id = v_order.id
           and coalesce(w.released_at, w.open_until)
               > now() - interval '15 minutes') then
      return query select 'already_paid'::text, v_order.id,
        v_order.view_token, null::integer, null::text, true;
      return;
    end if;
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
    v_order.total_paise, null::text, true;
end;
$$;

revoke all on function
  public.place_order(uuid, text, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.place_order(uuid, text, text, text, text, text, jsonb)
  to service_role;

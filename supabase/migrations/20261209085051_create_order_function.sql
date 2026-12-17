-- Step 27b: create_order, the only way an order is saved.
--
-- The checkout's server action calls it (through the admin client) with the
-- shop's slug, who is ordering, the address and the cart's lines
-- ([{"slug": "ladi-pav", "quantity": 2}, ...]). In one transaction it:
--   1. finds the shop by slug                      -> else 'unknown_shop'
--   2. matches every line to THIS shop's products  -> else 'unknown_product'
--   3. refuses sold-out products                   -> 'sold_out'
--   4. works out the total from today's prices     (the browser sends none)
--   5. saves the order, its lines (name and price copied) and its delivery
-- and returns the order's id, view token and total. Any error undoes all of
-- it, so there is never an order without its lines or its address.
--
-- Errors are raised with a short key as the message, and the product slugs
-- in DETAIL, so the server action can tell the shopper what to fix.
--
-- security invoker: it runs with the caller's rights. Only service_role may
-- call it, and service_role gets exactly the reads it needs below.

create function public.create_order(
  shop_slug text,
  customer_name text,
  customer_phone text,
  delivery_address text,
  lines jsonb
)
returns table (order_id uuid, view_token text, total_paise integer)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_shop_id uuid;
  v_bad text[];
  v_total bigint;
  v_order public.orders;
begin
  select s.id into v_shop_id from public.shops s where s.slug = shop_slug;
  if v_shop_id is null then
    raise exception 'unknown_shop';
  end if;

  if jsonb_typeof(lines) is distinct from 'array'
     or jsonb_array_length(lines) = 0 then
    raise exception 'empty_cart';
  end if;

  -- Lines that aren't one of this shop's products (another shop's slug, a
  -- deleted product, a typo).
  select array_agg(l.slug order by l.slug) into v_bad
  from jsonb_to_recordset(lines) as l (slug text, quantity integer)
  left join public.products p on p.shop_id = v_shop_id and p.slug = l.slug
  where p.id is null;
  if v_bad is not null then
    raise exception 'unknown_product'
      using detail = array_to_string(v_bad, ',');
  end if;

  select array_agg(l.slug order by l.slug) into v_bad
  from jsonb_to_recordset(lines) as l (slug text, quantity integer)
  join public.products p on p.shop_id = v_shop_id and p.slug = l.slug
  where not p.in_stock;
  if v_bad is not null then
    raise exception 'sold_out' using detail = array_to_string(v_bad, ',');
  end if;

  -- bigint while adding up, so a huge basket is refused instead of
  -- wrapping around.
  select sum(p.price_paise::bigint * l.quantity) into v_total
  from jsonb_to_recordset(lines) as l (slug text, quantity integer)
  join public.products p on p.shop_id = v_shop_id and p.slug = l.slug;
  if v_total > 2147483647 then
    raise exception 'total_too_large';
  end if;

  insert into public.orders (shop_id, customer_name, customer_phone, total_paise)
  values (v_shop_id, customer_name, customer_phone, v_total)
  returning * into v_order;

  -- Quantities outside 1-20 are refused by the table's CHECK.
  insert into public.order_items
    (order_id, product_id, product_name, qty, unit_price_paise)
  select v_order.id, p.id, p.name, l.quantity, p.price_paise
  from jsonb_to_recordset(lines) as l (slug text, quantity integer)
  join public.products p on p.shop_id = v_shop_id and p.slug = l.slug;

  insert into public.deliveries (order_id, shop_id, address)
  values (v_order.id, v_shop_id, delivery_address);

  order_id := v_order.id;
  view_token := v_order.view_token;
  total_paise := v_order.total_paise;
  return next;
end;
$$;

-- Only the server may place orders: the public API roles can't call it.
revoke all on function public.create_order(text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_order(text, text, text, text, jsonb)
  to service_role;

-- The function reads the shop and its products as service_role, which had no
-- grants on the catalogue until now. Read only.
grant select on public.shops, public.products to service_role;

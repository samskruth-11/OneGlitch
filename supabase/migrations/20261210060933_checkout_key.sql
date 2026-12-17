-- Step 28a: a checkout key makes placing an order safe to repeat.
--
-- The browser makes one random id (a UUID) per checkout and sends it with
-- every try. create_order now, in order:
--   1. finds the shop                                -> else 'unknown_shop'
--   2. waits for any other call with the same key to finish (a lock on the
--      key, held to the end of the transaction), so two tries at once can't
--      both save an order;
--   3. if an order with this key exists, returns it when the request is
--      the same one (shop, name, phone, address, lines), even if a product
--      sold out since; a different request with the same key is refused
--      with 'checkout_key_reused' (the browser then starts a new key);
--   4. otherwise checks and saves the order as before (Step 27b), with
--      the key.
-- So a lost answer, a refresh or a double tap gives back the first order
-- instead of making a second. The unique constraint is the database's own
-- guard behind the lock.
--
-- orders had no rows when this was written (checked on the live database),
-- so the column is NOT NULL with no default: an order can't be saved
-- without a key by mistake.

alter table public.orders add column checkout_key uuid not null;
alter table public.orders
  add constraint orders_checkout_key_key unique (checkout_key);

drop function public.create_order(text, text, text, text, jsonb);

create function public.create_order(
  checkout_key uuid,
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
  v_same boolean;
begin
  select s.id into v_shop_id from public.shops s where s.slug = shop_slug;
  if v_shop_id is null then
    raise exception 'unknown_shop';
  end if;

  -- One call at a time per key. Parameters that share a column's name are
  -- written create_order.<name>: inside a query, #variable_conflict
  -- use_column would read the bare name as the column.
  perform pg_advisory_xact_lock(
    hashtextextended('checkout:' || create_order.checkout_key::text, 0));

  select o.* into v_order
  from public.orders o
  where o.checkout_key = create_order.checkout_key;
  if found then
    v_same := v_order.shop_id = v_shop_id
      and v_order.customer_name = create_order.customer_name
      and v_order.customer_phone = create_order.customer_phone
      and (select d.address from public.deliveries d
           where d.order_id = v_order.id) = delivery_address
      and (select jsonb_agg(jsonb_build_array(p.slug, i.qty) order by p.slug)
           from public.order_items i
           join public.products p on p.id = i.product_id
           where i.order_id = v_order.id)
        = (select jsonb_agg(jsonb_build_array(l.slug, l.quantity)
                            order by l.slug)
           from jsonb_to_recordset(lines) as l (slug text, quantity integer));
    if v_same is not true then
      raise exception 'checkout_key_reused';
    end if;
    order_id := v_order.id;
    view_token := v_order.view_token;
    total_paise := v_order.total_paise;
    return next;
    return;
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

  insert into public.orders
    (checkout_key, shop_id, customer_name, customer_phone, total_paise)
  values
    (create_order.checkout_key, v_shop_id, create_order.customer_name,
     create_order.customer_phone, v_total)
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
revoke all on function
  public.create_order(uuid, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.create_order(uuid, text, text, text, text, jsonb)
  to service_role;

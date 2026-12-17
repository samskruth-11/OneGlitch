-- Receipts by email (11 Dec 2026): checkout asks for an email,
-- required, and the order keeps it, so a receipt can be sent once the
-- payment is confirmed.
--
-- orders.customer_email may be null only for the test orders placed before
-- this (no email was asked then). create_order refuses a missing one
-- ('missing_email'), so every new order has it. The table's check is loose
-- on purpose (something@something.something, no spaces, 3-254 characters):
-- the app checks the address properly first (Zod's email rule), and a
-- receipt that can't be delivered is the real test.
--
-- create_order takes the email after the phone. A repeat with the same
-- checkout key must also have the same email to count as the same request;
-- a different one is 'checkout_key_reused', as for the other fields.
--
-- Expand, then contract: the new create_order is added next to the old one
-- (without an email) instead of replacing it. The live site calls the old
-- one until the app code that sends the email is merged and deployed;
-- dropping it here would break checkout in between. A later migration drops
-- the old one once the new code is live.

alter table public.orders
  add column customer_email text
  check (
    customer_email is null
    or (char_length(customer_email) between 3 and 254
        and customer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  );

create function public.create_order(
  checkout_key uuid,
  shop_slug text,
  customer_name text,
  customer_phone text,
  customer_email text,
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
  if create_order.customer_email is null then
    raise exception 'missing_email';
  end if;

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
      and v_order.customer_email = create_order.customer_email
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
    (checkout_key, shop_id, customer_name, customer_phone, customer_email,
     total_paise)
  values
    (create_order.checkout_key, v_shop_id, create_order.customer_name,
     create_order.customer_phone, create_order.customer_email, v_total)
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
  public.create_order(uuid, text, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.create_order(uuid, text, text, text, text, text, jsonb)
  to service_role;

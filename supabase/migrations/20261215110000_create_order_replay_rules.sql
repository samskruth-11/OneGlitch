-- 15 Dec 2026: three changes to placing an order.
--
-- 1. When a saved order is given back for its checkout key.
--    create_order gives back the order already saved for a key when the
--    request is the same (a second tap, a lost answer, a refresh). Before,
--    "the same" was all it asked. So an unpaid order could be paid days
--    later at its old price, or after a product had sold out: the one-hour
--    life of a key was checked only in the browser. Now an UNPAID saved
--    order is given back only while it could still be placed as it is:
--      - it's less than an hour old, and
--      - every line's product is still in stock at the price the order holds.
--    Otherwise the key counts as used ('checkout_key_reused'), and the page
--    starts a new key and a new order at today's prices. A PAID order with
--    the same request is always given back (the page shows it as paid).
--
--    'checkout_key_reused' now carries the saved order's id in its detail.
--    Before the server lets the page start a new key, it asks whether that
--    order has been paid or has a payment on its way (run-checkout.ts), so a
--    payment the page never heard about can't be followed by a second one.
--    An order id is not personal data (the order page's secret is the view
--    token, which is not put here: details reach the database's log).
--
-- 2. One read of the catalogue per order. The product checks, the
--    total and the saved lines were separate statements, each seeing the
--    prices of its own moment (read committed): a price edit landing in
--    between gave a total that differed from its lines. Now one statement
--    reads the products into v_priced, and everything after uses that copy.
--
-- 3. No product under Rs 1. Razorpay's smallest order is Rs 1, so a
--    cart of one 50-paise item became a saved order that could never be
--    paid. The product form refuses it too (product-schema.ts).
--
-- Same name, arguments and result as before (create or replace), so the
-- grants stay (service_role only) and the code that's live keeps working:
-- to it, an order that's too old to give back looks like a changed cart.

alter table public.products
  drop constraint products_price_paise_check,
  add constraint products_price_paise_check check (price_paise >= 100);

create or replace function public.create_order(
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
  v_paid boolean;
  v_priced jsonb;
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

    v_paid := exists (
      select 1 from public.payments pay
      where pay.order_id = v_order.id and pay.status = 'paid');

    -- Change 1: an unpaid order is given back only while it's fresh.
    if v_same is true and not v_paid then
      v_same := v_order.created_at > now() - interval '1 hour'
        and not exists (
          select 1
          from public.order_items i
          join public.products p on p.id = i.product_id
          where i.order_id = v_order.id
            and (not p.in_stock or p.price_paise <> i.unit_price_paise));
    end if;

    if v_same is not true then
      raise exception 'checkout_key_reused' using detail = v_order.id::text;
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

  -- Change 2: the catalogue is read once, here. Each line with its product
  -- as it is at this moment (product_id is null when the shop has no such
  -- product); every check and insert below reads this copy.
  select jsonb_agg(jsonb_build_object(
           'slug', l.slug, 'quantity', l.quantity, 'product_id', p.id,
           'name', p.name, 'price_paise', p.price_paise,
           'in_stock', p.in_stock))
    into v_priced
  from jsonb_to_recordset(lines) as l (slug text, quantity integer)
  left join public.products p on p.shop_id = v_shop_id and p.slug = l.slug;

  -- Lines that aren't one of this shop's products (another shop's slug, a
  -- deleted product, a typo).
  select array_agg(x.slug order by x.slug) into v_bad
  from jsonb_to_recordset(v_priced) as x (slug text, product_id uuid)
  where x.product_id is null;
  if v_bad is not null then
    raise exception 'unknown_product'
      using detail = array_to_string(v_bad, ',');
  end if;

  select array_agg(x.slug order by x.slug) into v_bad
  from jsonb_to_recordset(v_priced) as x (slug text, in_stock boolean)
  where not x.in_stock;
  if v_bad is not null then
    raise exception 'sold_out' using detail = array_to_string(v_bad, ',');
  end if;

  -- bigint while adding up, so a huge basket is refused instead of
  -- wrapping around.
  select sum(x.price_paise::bigint * x.quantity) into v_total
  from jsonb_to_recordset(v_priced)
    as x (price_paise integer, quantity integer);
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
  select v_order.id, x.product_id, x.name, x.quantity, x.price_paise
  from jsonb_to_recordset(v_priced)
    as x (product_id uuid, name jsonb, quantity integer, price_paise integer);

  insert into public.deliveries (order_id, shop_id, address)
  values (v_order.id, v_shop_id, delivery_address);

  order_id := v_order.id;
  view_token := v_order.view_token;
  total_paise := v_order.total_paise;
  return next;
end;
$$;

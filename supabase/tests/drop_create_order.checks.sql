-- Checks for migration 20261225100000_drop_create_order. Run on the hosted
-- database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails.
-- The rules the old create_order checks covered that still matter, now on
-- place_order: who may call it, the refusals, and the email it saves.

-- 1. No create_order is left, whatever its arguments.
do $$
begin
  assert not exists (select 1 from pg_proc
                     where pronamespace = 'public'::regnamespace
                       and proname = 'create_order'),
    'a create_order is still there';
end $$;

-- 2. Only the server (service_role) may place an order.
do $$
declare f regprocedure :=
  'public.place_order(uuid, text, text, text, text, text, jsonb, uuid[])'
    ::regprocedure;
begin
  assert not has_function_privilege('anon', f, 'execute'), 'anon can call it';
  assert not has_function_privilege('authenticated', f, 'execute'),
    'authenticated can call it';
  assert has_function_privilege('service_role', f, 'execute'),
    'service_role cannot call it';
end $$;

-- Test data, read as the owner: an in-stock product and a sold-out one of
-- the shop (the sold-out one made here, rolled back with everything else).
insert into public.products (id, shop_id, slug, name, price_paise, in_stock)
values ('00000000-0000-0000-0000-000000905101',
        (select id from public.shops where slug = 'kesari-oven'),
        'drop-check-sold-out', '{"en": "Drop check bun"}', 4000, false);
select set_config('thela.dp1', (select id::text from public.products
  where shop_id = (select id from public.shops where slug = 'kesari-oven')
    and in_stock order by slug limit 1), true);

-- place(email, lines): place_order for a new cart, as the server calls it.
-- Answers the order's id, or 'refused:<message>'.
create function pg_temp.place(email text, lines jsonb)
returns text language plpgsql as $$
declare r record;
begin
  select * into r from public.place_order(gen_random_uuid(), 'kesari-oven',
    'Drop Check', '9000905101', email, '12 Test Road, Hubli 580020', lines);
  return r.order_id::text;
exception when raise_exception then
  return 'refused:' || sqlerrm;
end $$;
grant execute on function pg_temp.place(text, jsonb) to service_role;

set local role service_role;

-- 3. The email is saved with the order.
do $$
declare v_id text := pg_temp.place('drop-check@example.com',
  jsonb_build_array(jsonb_build_object(
    'product_id', current_setting('thela.dp1'), 'quantity', 1)));
begin
  assert v_id !~ '^refused:', 'the order was refused: ' || v_id;
  assert (select customer_email from public.orders where id = v_id::uuid)
    = 'drop-check@example.com', 'the email was not saved';
end $$;

-- 4. The refusals, each leaving nothing behind: no email, an empty cart, a
-- product the shop doesn't have, a sold-out product.
do $$
declare
  before bigint := (select count(*) from public.orders);
  one jsonb := jsonb_build_array(jsonb_build_object(
    'product_id', current_setting('thela.dp1'), 'quantity', 1));
begin
  assert pg_temp.place(null, one) = 'refused:missing_email',
    'an order without an email was not refused';
  assert pg_temp.place('drop-check@example.com', '[]'::jsonb)
    = 'refused:empty_cart', 'an empty cart was not refused';
  assert pg_temp.place('drop-check@example.com', jsonb_build_array(
    jsonb_build_object('product_id', gen_random_uuid(), 'quantity', 1)))
    = 'refused:unknown_product', 'an unknown product was not refused';
  assert pg_temp.place('drop-check@example.com', jsonb_build_array(
    jsonb_build_object('product_id', '00000000-0000-0000-0000-000000905101',
                       'quantity', 1)))
    = 'refused:sold_out', 'a sold-out product was not refused';
  assert (select count(*) from public.orders) = before + 0,
    'a refused order left rows behind';
end $$;

reset role;

select 'all 4 checks passed' as result;

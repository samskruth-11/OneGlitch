-- Checks for migration 20261215110000_create_order_replay_rules.
-- Run on the hosted database inside a transaction that is
-- always rolled back (npm run db:trial). Its own shop and products, so no
-- other checks file's rows are touched. Each check raises an error when it
-- fails, so reaching the last line means every check passed.

insert into public.shops (id, slug, name, city)
values ('00000000-0000-0000-0000-0000000a2001', 'audit-replay-shop',
        'Replay Test Shop', 'Hubballi');
insert into public.products (shop_id, slug, name, price_paise)
values
  ('00000000-0000-0000-0000-0000000a2001', 'replay-bun',
   '{"en": "Replay bun"}', 4000),
  ('00000000-0000-0000-0000-0000000a2001', 'replay-cake',
   '{"en": "Replay cake"}', 25000);

-- 1. No product under Rs 1 (Razorpay's smallest order); Rs 1 itself is fine.
do $$
begin
  begin
    insert into public.products (shop_id, slug, name, price_paise)
    values ('00000000-0000-0000-0000-0000000a2001', 'replay-sweet',
            '{"en": "Replay sweet"}', 99);
    raise exception 'FAIL: a 99-paise product was accepted';
  exception when check_violation then null;
  end;
  insert into public.products (shop_id, slug, name, price_paise)
  values ('00000000-0000-0000-0000-0000000a2001', 'replay-sweet',
          '{"en": "Replay sweet"}', 100);
end $$;

-- place(key, quantity of buns): create_order for the test shop, as the
-- server calls it. Answers the order's id, or the refusal as
-- 'refused:<message>:<detail>'.
create function pg_temp.place(key uuid, buns integer, address text
  default '12 MG Road, Hubballi')
returns text language plpgsql as $$
declare
  r record;
  detail text;
begin
  select * into r from public.create_order(
    key, 'audit-replay-shop', 'Test Customer', '9876543210',
    'asha@example.com', address,
    jsonb_build_array(
      jsonb_build_object('slug', 'replay-bun', 'quantity', buns)));
  return r.order_id::text;
exception when raise_exception then
  get stacked diagnostics detail = pg_exception_detail;
  return format('refused:%s:%s', sqlerrm, detail);
end $$;
grant execute on function pg_temp.place(uuid, integer, text) to service_role;

select set_config('thela.k1', gen_random_uuid()::text, true);
select set_config('thela.k2', gen_random_uuid()::text, true);
select set_config('thela.k3', gen_random_uuid()::text, true);

set local role service_role;

-- 2. A fresh unpaid order is given back for the same request; its total
--    and its lines agree (both from one read of the catalogue).
do $$
declare
  k uuid := current_setting('thela.k1')::uuid;
  first text := pg_temp.place(k, 2);
begin
  assert first !~ '^refused', format('first order: %s', first);
  assert pg_temp.place(k, 2) = first, 'the same request made another order';
  assert (select total_paise from public.orders where id = first::uuid) = 8000,
    'total is not 2 x 4000';
  assert (select sum(qty * unit_price_paise) from public.order_items
          where order_id = first::uuid) = 8000, 'lines do not add up to it';
  perform set_config('thela.o1', first, true);
end $$;

-- 3. A different request on the key is refused, naming the saved order.
do $$
declare
  answer text := pg_temp.place(current_setting('thela.k1')::uuid, 3);
begin
  assert answer = 'refused:checkout_key_reused:' || current_setting('thela.o1'),
    format('expected checkout_key_reused with the order id, got %s', answer);
end $$;

reset role;
update public.products set price_paise = 4500
where shop_id = '00000000-0000-0000-0000-0000000a2001' and slug = 'replay-bun';
set local role service_role;

-- 4. The price changed: the unpaid order isn't given back at the old price.
do $$
declare
  answer text := pg_temp.place(current_setting('thela.k1')::uuid, 2);
begin
  assert answer = 'refused:checkout_key_reused:' || current_setting('thela.o1'),
    format('an order at an old price was given back: %s', answer);
end $$;

reset role;
update public.products set price_paise = 4000, in_stock = false
where shop_id = '00000000-0000-0000-0000-0000000a2001' and slug = 'replay-bun';
set local role service_role;

-- 5. Sold out since: not given back either.
do $$
declare
  answer text := pg_temp.place(current_setting('thela.k1')::uuid, 2);
begin
  assert answer = 'refused:checkout_key_reused:' || current_setting('thela.o1'),
    format('an order for a sold-out product was given back: %s', answer);
end $$;

reset role;
update public.products set in_stock = true
where shop_id = '00000000-0000-0000-0000-0000000a2001' and slug = 'replay-bun';
set local role service_role;

-- 6. Back in stock at the same price: given back again; an hour later, not.
do $$
declare
  k uuid := current_setting('thela.k1')::uuid;
begin
  assert pg_temp.place(k, 2) = current_setting('thela.o1'),
    'a fresh order was not given back';
end $$;

reset role;
update public.orders set created_at = now() - interval '61 minutes'
where id = current_setting('thela.o1')::uuid;
set local role service_role;

do $$
declare
  answer text := pg_temp.place(current_setting('thela.k1')::uuid, 2);
begin
  assert answer = 'refused:checkout_key_reused:' || current_setting('thela.o1'),
    format('an hour-old unpaid order was given back: %s', answer);
end $$;

-- 7. A PAID order is always given back for the same request, however old
--    and whatever the price is now; a different request is still refused,
--    naming it (the server then tells the shopper it's already paid).
do $$
declare
  k uuid := current_setting('thela.k2')::uuid;
  paid text := pg_temp.place(k, 1);
begin
  assert paid !~ '^refused', format('second order: %s', paid);
  perform set_config('thela.o2', paid, true);
end $$;

reset role;
insert into public.payments
  (order_id, razorpay_order_id, razorpay_payment_id, status, amount_paise)
values (current_setting('thela.o2')::uuid, 'order_AuditReplay2',
        'pay_AuditReplay2', 'paid', 4000);
update public.orders set created_at = now() - interval '3 hours'
where id = current_setting('thela.o2')::uuid;
update public.products set price_paise = 5000
where shop_id = '00000000-0000-0000-0000-0000000a2001' and slug = 'replay-bun';
set local role service_role;

do $$
declare
  k uuid := current_setting('thela.k2')::uuid;
  other text := pg_temp.place(k, 1, '99 Station Road, Hubballi');
begin
  assert pg_temp.place(k, 1) = current_setting('thela.o2'),
    'a paid order was not given back';
  assert other = 'refused:checkout_key_reused:' || current_setting('thela.o2'),
    format('expected the paid order to be named, got %s', other);
end $$;

-- 8. A new key at today's price: the order holds 5000, lines and total.
do $$
declare
  o text := pg_temp.place(current_setting('thela.k3')::uuid, 2);
begin
  assert o !~ '^refused', format('third order: %s', o);
  assert (select total_paise from public.orders where id = o::uuid) = 10000,
    'total is not 2 x 5000';
  assert (select unit_price_paise from public.order_items
          where order_id = o::uuid) = 5000, 'the line is not at 5000';
end $$;

-- 9. The refusals for products are unchanged.
do $$
declare
  r record;
  detail text;
begin
  select * into r from public.create_order(
    gen_random_uuid(), 'audit-replay-shop', 'Test Customer', '9876543210',
    'asha@example.com', '12 MG Road, Hubballi',
    '[{"slug": "no-such-bun", "quantity": 1},
      {"slug": "replay-cake", "quantity": 1}]'::jsonb);
  raise exception 'FAIL: an unknown product was ordered';
exception when raise_exception then
  get stacked diagnostics detail = pg_exception_detail;
  assert sqlerrm = 'unknown_product' and detail = 'no-such-bun',
    format('expected unknown_product:no-such-bun, got %s:%s', sqlerrm, detail);
end $$;

reset role;

select 'create_order_replay_rules: all 9 checks passed' as result;

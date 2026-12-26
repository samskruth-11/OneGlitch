-- Checks for migration 20261224111000_place_order.
-- Run on the hosted database inside a transaction that is always rolled
-- back (npm run db:trial). Its own shop and products, so no other checks
-- file's rows are touched. Each check raises an error when it fails, so
-- reaching the last line means every check passed.

insert into public.shops (id, slug, name, city)
values ('00000000-0000-0000-0000-000000902002', 'place-checks-shop',
        'Place Checks Shop', 'Hubballi');
insert into public.products (id, shop_id, slug, name, price_paise)
values
  ('00000000-0000-0000-0000-000000902101',
   '00000000-0000-0000-0000-000000902002', 'place-bun',
   '{"en": "Place bun"}', 4000),
  ('00000000-0000-0000-0000-000000902102',
   '00000000-0000-0000-0000-000000902002', 'place-cake',
   '{"en": "Place cake"}', 25000);

-- place(cart, buns, cakes, phone): place_order for the test shop, as the
-- server calls it. Answers 'outcome:order id:token?:razorpay order:same
-- phone:own cart', or 'refused:<message>:<detail>'. (Checks as migration
-- 20261224201000_checkout_flight_expiry left place_order.)
create function pg_temp.place_by_id(cart uuid, buns integer, cakes integer default 0,
  phone text default '9876500002')
returns text language plpgsql as $$
declare
  r record;
  detail text;
  items jsonb := '[]'::jsonb;
begin
  if buns > 0 then
    items := items || jsonb_build_object(
      'product_id', '00000000-0000-0000-0000-000000902101', 'quantity', buns);
  end if;
  if cakes > 0 then
    items := items || jsonb_build_object(
      'product_id', '00000000-0000-0000-0000-000000902102', 'quantity', cakes);
  end if;
  select * into r from public.place_order(
    cart, 'place-checks-shop', 'Place Checker', phone, 'place@example.com',
    '12 MG Road, Hubballi', items);
  return format('%s:%s:%s:%s:%s:%s', r.outcome, r.order_id,
    case when r.view_token is null then 'no-token' else 'token' end,
    coalesce(r.razorpay_order_id, '-'), r.same_phone::text,
    r.own_cart::text);
exception when raise_exception then
  get stacked diagnostics detail = pg_exception_detail;
  return format('refused:%s:%s', sqlerrm, detail);
end $$;
grant execute on function pg_temp.place_by_id(uuid, integer, integer, text)
  to service_role;

-- The order id in a place() answer.
create function pg_temp.id_of(answer text) returns uuid
language sql as $$ select split_part(answer, ':', 2)::uuid $$;
grant execute on function pg_temp.id_of(text) to service_role;

select set_config('thela.c1', gen_random_uuid()::text, true);
select set_config('thela.c2', gen_random_uuid()::text, true);
select set_config('thela.c3', gen_random_uuid()::text, true);
select set_config('thela.c4', gen_random_uuid()::text, true);

set local role service_role;

-- 1. A new order by product id, then the same request resumes it; its
--    total and lines agree.
do $$
declare
  c uuid := current_setting('thela.c1')::uuid;
  first text := pg_temp.place_by_id(c, 2);
  o uuid;
begin
  assert first ~ '^placed:', format('first: %s', first);
  o := pg_temp.id_of(first);
  assert pg_temp.place_by_id(c, 2) ~ ('^resumed:' || o), 'the same request was not resumed';
  assert (select total_paise from public.orders where id = o) = 8000, 'total';
  assert (select sum(qty * unit_price_paise) from public.order_items
          where order_id = o) = 8000, 'lines do not add up';
  assert (select cart_key from public.orders where id = o) = c, 'cart key';
  perform set_config('thela.o1', o::text, true);
end $$;

-- 2. A changed cart with no Razorpay order: the old order is closed here
--    and a new one placed; one open order for the cart.
do $$
declare
  c uuid := current_setting('thela.c1')::uuid;
  answer text := pg_temp.place_by_id(c, 3);
begin
  assert answer ~ '^placed:', format('changed cart: %s', answer);
  assert (select closed_at is not null from public.orders
          where id = current_setting('thela.o1')::uuid), 'old order still open';
  assert (select count(*) from public.orders
          where cart_key = c and closed_at is null) = 1, 'not one open order';
  perform set_config('thela.o2', pg_temp.id_of(answer)::text, true);
end $$;

-- 3. With a payment window open: the same cart resumes (a second tab),
--    a changed cart waits.
reset role;
-- As the server saves it now: with its 12-minute capture window.
insert into public.payments
  (order_id, razorpay_order_id, amount_paise, capture_minutes)
values (current_setting('thela.o2')::uuid, 'order_PlaceCheck2', 12000, 12);
set local role service_role;

do $$
declare
  c uuid := current_setting('thela.c1')::uuid;
  o uuid := current_setting('thela.o2')::uuid;
  w uuid := public.open_payment_window(o, 600);
begin
  assert pg_temp.place_by_id(c, 3) ~ ('^resumed:' || o), 'second tab not resumed';
  assert pg_temp.place_by_id(c, 1) ~ ('^in_progress:' || o),
    format('changed cart with a window open: %s', pg_temp.place_by_id(c, 1));
  perform public.close_payment_window(w);
end $$;

-- 4. The window closed a moment ago: ask Razorpay first ('reconcile',
--    naming its order); once the server has closed the order, a new one.
do $$
declare
  c uuid := current_setting('thela.c1')::uuid;
  o uuid := current_setting('thela.o2')::uuid;
  answer text := pg_temp.place_by_id(c, 1);
begin
  assert answer = format('reconcile:%s:no-token:order_PlaceCheck2:true:true',
                         o),
    format('expected reconcile, got %s', answer);
  assert public.close_checkout(o), 'close_checkout refused';
  answer := pg_temp.place_by_id(c, 1);
  assert answer ~ '^placed:', format('after the close: %s', answer);
  perform set_config('thela.o3', pg_temp.id_of(answer)::text, true);
end $$;

-- 5. Paid: the same request says paid; a changed one says already paid,
--    with the page token only for the same phone, and the order is NOT
--    closed: if that answer is lost, the next tap hears it again instead
--    of placing a second order for the whole cart.
reset role;
insert into public.payments
  (order_id, razorpay_order_id, razorpay_payment_id, status, amount_paise,
   paid_at)
values (current_setting('thela.o3')::uuid, 'order_PlaceCheck3',
        'pay_PlaceCheck3', 'paid', 4000, now());
set local role service_role;

do $$
declare
  c uuid := current_setting('thela.c1')::uuid;
  o uuid := current_setting('thela.o3')::uuid;
begin
  assert pg_temp.place_by_id(c, 1) ~ ('^paid:' || o), 'paid order not given back';
  assert pg_temp.place_by_id(c, 1, 0, '9876500099')
    = format('already_paid:%s:no-token:-:false:true', o),
    'another phone got the paid order''s page';
  -- The same answer again (a lost response, a lookup that failed), with
  -- the page token for the order's own phone.
  assert pg_temp.place_by_id(c, 2)
    = format('already_paid:%s:token:-:true:true', o),
    format('a second tap placed a new order: %s', pg_temp.place_by_id(c, 2));
  assert pg_temp.place_by_id(c, 5)
    = format('already_paid:%s:token:-:true:true', o), 'third tap';
  assert (select closed_at is null from public.orders where id = o),
    'the paid order was closed';
  assert (select count(*) from public.orders where cart_key = c) = 3,
    'another order was made for the cart';
end $$;

-- 6. A product deleted since (R02): the order can't be resumed without
--    it, and ordering it again is refused by id.
do $$
declare
  c uuid := current_setting('thela.c2')::uuid;
  answer text := pg_temp.place_by_id(c, 1, 1);
begin
  assert answer ~ '^placed:', format('bun and cake: %s', answer);
  perform set_config('thela.o6', pg_temp.id_of(answer)::text, true);
end $$;

reset role;
delete from public.products where id = '00000000-0000-0000-0000-000000902102';
set local role service_role;

do $$
declare
  c uuid := current_setting('thela.c2')::uuid;
  answer text := pg_temp.place_by_id(c, 1, 1);
begin
  assert answer = 'refused:unknown_product:00000000-0000-0000-0000-000000902102',
    format('deleted product: %s', answer);
  answer := pg_temp.place_by_id(c, 1);
  assert answer ~ '^placed:' and pg_temp.id_of(answer)
         <> current_setting('thela.o6')::uuid,
    format('the bun alone revived the old order: %s', answer);
  assert (select total_paise from public.orders
          where id = pg_temp.id_of(answer)) = 4000, 'not the bun alone';
end $$;

-- 7. Another cart, the same phone, a window open there: 'phone_busy', with
--    nothing about that order (no id, no token). Window closed: reconcile,
--    marked as another cart's (own_cart false). Another phone: placed.
do $$
declare
  c3 uuid := current_setting('thela.c3')::uuid;
  c4 uuid := current_setting('thela.c4')::uuid;
  answer text := pg_temp.place_by_id(c3, 2, 0, '9876500003');
  o uuid := pg_temp.id_of(answer);
  w uuid;
begin
  assert answer ~ '^placed:', format('cart 3: %s', answer);
  reset role;
  insert into public.payments
    (order_id, razorpay_order_id, amount_paise, capture_minutes)
  values (o, 'order_PlaceCheck7', 8000, 12);
  set local role service_role;
  w := public.open_payment_window(o, 600);
  answer := pg_temp.place_by_id(c4, 2, 0, '9876500003');
  assert answer = 'phone_busy::no-token:-:true:false',
    format('same phone, other cart, window open: %s', answer);
  perform public.close_payment_window(w);
  answer := pg_temp.place_by_id(c4, 2, 0, '9876500003');
  assert answer = format('reconcile:%s:no-token:order_PlaceCheck7:true:false',
                         o),
    format('same phone, other cart, window closed: %s', answer);
  -- The server found that order captured (webhook not landed yet): it
  -- passes it in skip_order_ids, and this cart gets its own order; that
  -- order is left open (it's its own cart's checkout).
  assert (select r.outcome from public.place_order(
            c4, 'place-checks-shop', 'Place Checker', '9876500003',
            'place@example.com', '12 MG Road, Hubballi',
            '[{"product_id": "00000000-0000-0000-0000-000000902101",
               "quantity": 2}]',
            array[o]) r) = 'placed',
    'a skipped order still held the phone up';
  assert (select closed_at is null from public.orders where id = o),
    'the skipped order was closed';
  assert pg_temp.place_by_id(c4, 2, 0, '9876500004') ~ '^placed:',
    'another phone was held up';
end $$;

-- 9. Another cart's PAID order for this phone: never given to this
--    request (a phone number is easy to know), never closed (it's its own
--    cart's checkout); this cart gets a new order of its own.
reset role;
insert into public.shops (id, slug, name, city)
values ('00000000-0000-0000-0000-000000902003', 'place-checks-other',
        'Place Checks Other', 'Hubballi');
insert into public.products (id, shop_id, slug, name, price_paise)
values ('00000000-0000-0000-0000-000000902103',
        '00000000-0000-0000-0000-000000902003', 'other-bun',
        '{"en": "Other bun"}', 3000);

create function pg_temp.place_other(cart uuid) returns text
language plpgsql as $$
declare
  r record;
begin
  select * into r from public.place_order(
    cart, 'place-checks-other', 'Place Checker', '9876500005',
    'place@example.com', '12 MG Road, Hubballi',
    '[{"product_id": "00000000-0000-0000-0000-000000902103", "quantity": 1}]');
  return format('%s:%s:%s', r.outcome, r.order_id,
    case when r.view_token is null then 'no-token' else 'token' end);
end $$;
grant execute on function pg_temp.place_other(uuid) to service_role;
set local role service_role;

do $$
declare
  a text := pg_temp.place_other(gen_random_uuid());
  paid uuid := split_part(a, ':', 2)::uuid;
  b text;
begin
  reset role;
  insert into public.payments
    (order_id, razorpay_order_id, razorpay_payment_id, status, amount_paise,
     paid_at, capture_minutes)
  values (paid, 'order_PlaceCheck9', 'pay_PlaceCheck9', 'paid', 3000, now(),
          12);
  insert into public.payment_windows (order_id, opened_at, open_until,
                                      released_at)
  values (paid, now() - interval '2 minutes', now() + interval '9 minutes',
          now() - interval '1 minute');
  set local role service_role;
  b := pg_temp.place_other(gen_random_uuid());
  assert b ~ '^placed:' and split_part(b, ':', 2)::uuid <> paid,
    format('another cart got the paid order: %s', b);
  assert (select closed_at is null from public.orders where id = paid),
    'another cart''s paid order was closed';
end $$;

-- 10. An order whose Razorpay order was made without the short capture
--     window (before 24 Dec 2026) isn't resumed, even for the same
--     request: it's reconciled (with its capture window, null) and then
--     replaced, so new payments get the short window.
do $$
declare
  c uuid := gen_random_uuid();
  first text := pg_temp.place_by_id(c, 1, 0, '9876500006');
  o uuid := pg_temp.id_of(first);
  r record;
begin
  reset role;
  insert into public.payments (order_id, razorpay_order_id, amount_paise)
  values (o, 'order_PlaceCheck10', 4500);
  set local role service_role;
  select * into r from public.place_order(
    c, 'place-checks-shop', 'Place Checker', '9876500006',
    'place@example.com', '12 MG Road, Hubballi',
    '[{"product_id": "00000000-0000-0000-0000-000000902101", "quantity": 1}]');
  assert r.outcome = 'reconcile' and r.order_id = o
         and r.capture_minutes is null,
    format('an old Razorpay order was resumed: %s', r.outcome);
end $$;

-- 8. Price changed or sold out since: not resumed.
do $$
declare
  c uuid := current_setting('thela.c2')::uuid;
  o text := pg_temp.place_by_id(c, 1);
begin
  reset role;
  update public.products set price_paise = 4500
  where id = '00000000-0000-0000-0000-000000902101';
  set local role service_role;
  assert pg_temp.place_by_id(c, 1) !~ ('^resumed:' || pg_temp.id_of(o)),
    'an order at the old price was resumed';
  reset role;
  update public.products set in_stock = false
  where id = '00000000-0000-0000-0000-000000902101';
  set local role service_role;
  assert pg_temp.place_by_id(c, 1)
    = 'refused:sold_out:00000000-0000-0000-0000-000000902101', 'sold out';
end $$;

reset role;
set local role anon;
do $$
begin
  begin
    perform public.place_order(gen_random_uuid(), 'place-checks-shop', 'A',
      '9876500002', 'a@example.com', '12 MG Road, Hubballi', '[]');
    raise exception 'FAIL: anon placed an order';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'place_order: all 10 checks passed' as result;

-- Checks for migration 20261224110000_checkout_per_cart, with
-- checkout_flight as 20261224202000_checkout_flight_always_asks left it.
-- Run on the hosted database inside a transaction that is always rolled
-- back (npm run db:trial). Its own shop and orders, so no other checks
-- file's rows are touched. Each check raises an error when it fails, so
-- reaching the last line means every check passed.

insert into public.shops (id, slug, name, city)
values ('00000000-0000-0000-0000-000000902001', 'cart-checks-shop',
        'Cart Checks Shop', 'Hubballi');

-- order(cart, legacy): an order row as the order functions write it. A
-- legacy order (the old create_order) has checkout_key = cart_key; a new
-- one gets its own checkout_key.
create function pg_temp.order_row(cart uuid, legacy boolean default false)
returns uuid language sql as $$
  insert into public.orders
    (shop_id, customer_name, customer_phone, customer_email, total_paise,
     checkout_key, cart_key)
  values ('00000000-0000-0000-0000-000000902001', 'Cart Checker',
          '9876500001', 'cart@example.com', 5000,
          case when legacy then cart else gen_random_uuid() end,
          case when legacy then null else cart end)
  returning id;
$$;

create function pg_temp.razorpay_row(o uuid, made timestamptz default now())
returns void language sql as $$
  insert into public.payments (order_id, razorpay_order_id, amount_paise,
                               created_at)
  values (o, 'order_CartCheck' || replace(o::text, '-', ''), 5000, made);
$$;

select set_config('thela.cart1', gen_random_uuid()::text, true);
select set_config('thela.cart2', gen_random_uuid()::text, true);

-- 1. An order inserted without a cart key (the old create_order) is its
--    own cart: cart_key is its checkout_key.
do $$
declare
  o uuid := pg_temp.order_row(current_setting('thela.cart2')::uuid, true);
begin
  assert (select cart_key = checkout_key from public.orders where id = o),
    'a legacy order did not get its checkout key as its cart key';
  perform set_config('thela.legacy', o::text, true);
end $$;

-- 2. One open order per cart: a second is refused; once the first is
--    closed, a second is fine.
do $$
declare
  cart uuid := current_setting('thela.cart1')::uuid;
  first uuid := pg_temp.order_row(cart);
begin
  begin
    perform pg_temp.order_row(cart);
    raise exception 'FAIL: a second open order was saved for one cart';
  exception when unique_violation then null;
  end;
  update public.orders set closed_at = now() where id = first;
  perform set_config('thela.o1', pg_temp.order_row(cart)::text, true);
end $$;

set local role service_role;

-- 3. The flight of an order: none without a Razorpay order; maybe as soon
--    as it has one (Razorpay is asked), window_open while a window is
--    open, maybe again after it closes, however long after; paid once
--    captured.
do $$
declare
  o uuid := current_setting('thela.o1')::uuid;
  w uuid;
begin
  assert public.checkout_flight(o) = 'none', 'expected none (no payments row)';
  reset role;
  perform pg_temp.razorpay_row(o);
  set local role service_role;
  assert public.checkout_flight(o) = 'maybe',
    'expected maybe (a Razorpay order, no window yet)';
  w := public.open_payment_window(o, 600);
  assert w is not null, 'no window was handed out on an open order';
  assert public.checkout_flight(o) = 'window_open', 'expected window_open';
  assert public.close_checkout(o) = false,
    'an order with an open window was closed';
  assert public.close_payment_window(w), 'closing the window said no';
  assert public.close_payment_window(w) = false, 'a window closed twice';
  assert public.checkout_flight(o) = 'maybe', 'expected maybe after closing';
  perform set_config('thela.w1', w::text, true);
end $$;

reset role;
update public.payment_windows
set opened_at = now() - interval '30 minutes',
    released_at = now() - interval '16 minutes'
where id = current_setting('thela.w1')::uuid;
set local role service_role;

-- A webhook can arrive up to a day late: a capture it hasn't delivered
-- yet must not let the order be replaced unasked.
do $$
declare
  o uuid := current_setting('thela.o1')::uuid;
begin
  assert public.checkout_flight(o) = 'maybe',
    'expected maybe 16 minutes after the window closed';
end $$;

-- 3b. Still maybe a day and more after the window closed: a payment the
--     webhook never delivered (a wrong secret, an amount mismatch) may be
--     captured, so the server asks Razorpay before replacing it; letting
--     this run out allowed a second payment (a final review).
reset role;
update public.payments
set capture_minutes = 12, created_at = now() - interval '27 hours'
where order_id = current_setting('thela.o1')::uuid;
update public.payment_windows
set opened_at = now() - interval '26 hours',
    released_at = now() - interval '25 hours'
where id = current_setting('thela.w1')::uuid;
set local role service_role;

do $$
begin
  assert public.checkout_flight(current_setting('thela.o1')::uuid) = 'maybe',
    'expected maybe a day and more after the window closed';
end $$;

reset role;
update public.payments set capture_minutes = null
where order_id = current_setting('thela.o1')::uuid;
update public.payment_windows
set opened_at = now() - interval '30 minutes',
    released_at = now() - interval '16 minutes'
where id = current_setting('thela.w1')::uuid;
set local role service_role;

-- 4. A window that ran out without being closed counts from its end.
reset role;
update public.payment_windows
set released_at = null, open_until = now() - interval '5 minutes'
where id = current_setting('thela.w1')::uuid;
set local role service_role;

do $$
begin
  assert public.checkout_flight(current_setting('thela.o1')::uuid) = 'maybe',
    'expected maybe 5 minutes after a window ran out';
end $$;

-- 5. An order made before (legacy) with a Razorpay order: maybe, recent
--    or old (Razorpay's answer and its age decide in the server).
reset role;
select pg_temp.razorpay_row(current_setting('thela.legacy')::uuid);
set local role service_role;

do $$
begin
  assert public.checkout_flight(current_setting('thela.legacy')::uuid)
    = 'maybe', 'expected maybe for a recent legacy Razorpay order';
end $$;

reset role;
update public.payments set created_at = now() - interval '3 days'
where order_id = current_setting('thela.legacy')::uuid;
set local role service_role;

do $$
begin
  assert public.checkout_flight(current_setting('thela.legacy')::uuid)
    = 'maybe', 'expected maybe for a 3-day-old legacy Razorpay order';
end $$;

reset role;
update public.payments set created_at = now() - interval '5 days'
where order_id = current_setting('thela.legacy')::uuid;
set local role service_role;

do $$
begin
  assert public.checkout_flight(current_setting('thela.legacy')::uuid)
    = 'maybe', 'expected maybe for a 5-day-old legacy Razorpay order';
end $$;

-- 6. close_checkout closes (the server calls it once Razorpay has said
--    nothing can land), once, and a closed order gets no window.
do $$
declare
  o uuid := current_setting('thela.legacy')::uuid;
begin
  assert public.close_checkout(o), 'a quiet order was not closed';
  assert (select closed_at is not null from public.orders where id = o),
    'closed_at was not set';
  assert public.close_checkout(o), 'closing twice did not say closed';
  assert public.open_payment_window(o, 600) is null,
    'a window was handed out on a closed order';
  begin
    perform public.open_payment_window(current_setting('thela.o1')::uuid, 5);
    raise exception 'FAIL: a 5-second window was accepted';
  exception when raise_exception then
    assert sqlerrm = 'bad_window_length', sqlerrm;
  end;
end $$;

-- 7. Paid: flight says so; no window, no close.
reset role;
update public.payments
set status = 'paid', razorpay_payment_id = 'pay_CartCheck1',
    paid_at = now()
where order_id = current_setting('thela.o1')::uuid;
set local role service_role;

do $$
declare
  o uuid := current_setting('thela.o1')::uuid;
begin
  assert public.checkout_flight(o) = 'paid', 'expected paid';
  assert public.open_payment_window(o, 600) is null,
    'a window was handed out on a paid order';
  assert public.close_checkout(o) = false, 'close_checkout closed a paid order';
end $$;

-- 8. service_role may change closed_at only; the browser roles nothing.
do $$
begin
  begin
    update public.orders set total_paise = 1
    where id = current_setting('thela.o1')::uuid;
    raise exception 'FAIL: service_role changed an order total';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
set local role anon;
do $$
begin
  begin
    perform public.close_checkout(current_setting('thela.o1')::uuid);
    raise exception 'FAIL: anon closed a checkout';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.payment_windows;
    raise exception 'FAIL: anon read payment windows';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'checkout_per_cart: all 8 checks passed' as result;

-- Step 39a: 10,000 paid orders for Kesari Oven, so the orders board can be
-- tried at a real shop's scale. Every name, number, email and address here
-- is made up. Run it with `npm run db:seed-orders`; take it away with
-- `npm run db:unseed-orders` (supabase/demo/remove-seed-orders.sql).
--
-- A script, not a migration (DECISIONS, Step 39): this is demo data, not
-- schema. A migration would replay into every new database (a branch, a
-- local reset) and stay in the history for good; this runs only when asked.
--
-- How it stays safe to run again (idempotent):
--   - Order n's id is md5('thela-seed-39:' || n) shaped as a uuid, and
--     every "random" choice comes from the bytes of that same hash. No random(),
--     no now(): a second run computes exactly the same rows.
--   - Every insert is `on conflict do nothing`, so rows already there (even
--     ones the owner has moved along since) are left as they are.
--   - One transaction: all 10,000 orders or none.
--
-- The tag, for the clean-up: each seeded payment's Razorpay order id is
-- 'order_seed39' + n (00001 to 10000). No real Razorpay id looks like that.
--
-- What it does NOT set off (checked on the live database, 13 Dec 2026):
--   - Realtime: every trigger on these tables (shop_signal, order_status,
--     check_delivery_move) fires on UPDATE only, and none of the tables is
--     in a Realtime publication, so inserts send no pings.
--   - Receipt emails: only the Razorpay webhook sends them, for a signed
--     Razorpay event, which these made-up ids never get. receipt_sent_at is
--     set as well, so receipt_for() returns nothing for them anyway.
begin;

-- The products the lines are made of, pinned by slug, numbered 1 to 8: the
-- same eight on every run. Picking by position in the live catalogue
-- instead would shift every pick when a product is added, so a second run
-- would add other items to orders already seeded (found in a code review).
create temp table seed_products on commit drop as
select pick.k::int as k, p.id, p.name, p.price_paise
from unnest(array['benne-biscuit-200g', 'black-forest-500g',
                  'brown-bread-400g', 'ladi-pav-6', 'milk-bread-400g',
                  'nankhatai-250g', 'plum-cake-500g', 'vanilla-cupcake'])
       with ordinality as pick (slug, k)
join public.products p on p.slug = pick.slug
join public.shops s on s.id = p.shop_id and s.slug = 'kesari-oven';

do $$
begin
  if not exists (select 1 from public.shops where slug = 'kesari-oven') then
    raise exception 'Shop kesari-oven not found: nothing seeded.';
  end if;
  if (select count(*) from seed_products) <> 8 then
    raise exception 'Kesari Oven has % of the 8 pinned products: nothing seeded.',
      (select count(*) from seed_products);
  end if;
end;
$$;

-- One row per order: its number and its hash bytes.
create temp table seed on commit drop as
with shop as (
  select id from public.shops where slug = 'kesari-oven'
)
select
  n,
  -- The hash shaped as a version-4 uuid (the version digit 4, the variant
  -- digit 8), like gen_random_uuid()'s. Postgres would take any 128 bits
  -- as a uuid, but the board checks ids with Zod's z.uuid(), which
  -- follows RFC 9562 and refuses the rest (BUGS, Step 39a).
  (substr(hash.m, 1, 12) || '4' || substr(hash.m, 14, 3) || '8'
    || substr(hash.m, 18, 15))::uuid as order_id,
  decode(hash.m, 'hex') as h,
  (select id from shop) as shop_id
from generate_series(1, 10000) as n,
  lateral (select md5('thela-seed-39:' || n) as m) as hash;

-- The lines: 1 to 3 different products (consecutive pinned numbers, so
-- never the same one twice, as there are 8), 1 to 3 of each. These rows
-- are exactly what's inserted, and the order's total is their sum.
create temp table seed_lines on commit drop as
select
  s.order_id,
  sp.id as product_id,
  sp.name as product_name,
  sp.price_paise as price,
  1 + get_byte(s.h, 8 + line) % 3 as qty
from seed s
cross join lateral generate_series(0, get_byte(s.h, 5) % 3) as line
join seed_products sp on sp.k = 1 + (get_byte(s.h, 6) + line) % 8;

-- The orders, newest first: order 1 is from 13 Dec 2026, 06:00 IST, and
-- each one after it about 50 minutes older, so 10,000 span roughly a year.
create temp table seed_orders on commit drop as
select
  s.order_id,
  s.shop_id,
  s.n,
  first_name || ' ' || last_name as customer_name,
  -- Made-up numbers in one block: 90000 00001 to 90000 10000.
  '90000' || lpad(s.n::text, 5, '0') as customer_phone,
  lower(first_name || '.' || last_name || s.n) || '@example.com' as email,
  (1 + get_byte(s.h, 2) % 240) || ', ' || street || ', ' || area
    || ', Hubballi 5800' || (20 + get_byte(s.h, 4) % 12) as address,
  timestamptz '2026-12-13 06:00:00+05:30'
    - (s.n - 1) * interval '50 minutes'
    - (get_byte(s.h, 3) % 40) * interval '1 minute' as created_at,
  -- The newest 30 are still to do; the rest are finished (1 in 20 cancelled).
  case
    when s.n <= 8 then 'placed'
    when s.n <= 16 then 'confirmed'
    when s.n <= 24 then 'packed'
    when s.n <= 30 then 'out_for_delivery'
    when get_byte(s.h, 7) % 20 = 0 then 'cancelled'
    else 'delivered'
  end::public.delivery_status as status,
  (select sum(l.qty * l.price) from seed_lines l
   where l.order_id = s.order_id)::integer as total_paise
from seed s,
  lateral (select
    (array['Asha', 'Bhavana', 'Chetan', 'Deepa', 'Farhan', 'Gayatri',
           'Harish', 'Ishaan', 'Jyoti', 'Kiran', 'Lakshmi', 'Manoj',
           'Nandini', 'Omkar', 'Pallavi', 'Rahul', 'Sneha', 'Tanvir',
           'Usha', 'Varun', 'Yamini', 'Zoya', 'Prakash', 'Meera'])
      [1 + get_byte(s.h, 0) % 24] as first_name,
    (array['Rao', 'Patil', 'Kulkarni', 'Hegde', 'Naik', 'Shetty',
           'Desai', 'Joshi', 'Kamath', 'Bhat', 'Gowda', 'Khan',
           'Pai', 'Iyer', 'Menon', 'Reddy'])
      [1 + get_byte(s.h, 1) % 16] as last_name,
    (array['Station Road', 'Lamington Road', 'Club Road', 'Gokul Road',
           'Desai Cross', 'Koppikar Road', 'Line Bazaar', 'Market Road'])
      [1 + get_byte(s.h, 9) % 8] as street,
    (array['Vidyanagar', 'Keshwapur', 'Deshpande Nagar', 'Gokul',
           'Unkal', 'Navanagar', 'Old Hubli', 'Shirur Park'])
      [1 + get_byte(s.h, 10) % 8] as area
  ) as words;

insert into public.orders (
  id, shop_id, customer_name, customer_phone, customer_email,
  total_paise, checkout_key, created_at)
select order_id, shop_id, customer_name, customer_phone, email,
  total_paise, md5('thela-seed-39-checkout:' || n)::uuid, created_at
from seed_orders
on conflict do nothing;

insert into public.order_items (
  order_id, product_id, product_name, qty, unit_price_paise)
select order_id, product_id, product_name, qty, price
from seed_lines
on conflict do nothing;

insert into public.payments (
  order_id, razorpay_order_id, razorpay_payment_id, status, amount_paise,
  created_at, paid_at, receipt_sent_at)
select order_id,
  'order_seed39' || lpad(n::text, 5, '0'),
  'pay_seed39' || lpad(n::text, 5, '0'),
  'paid', total_paise,
  created_at,
  created_at + interval '1 minute',
  created_at + interval '1 minute'
from seed_orders
on conflict do nothing;

insert into public.deliveries (order_id, shop_id, address, status, updated_at)
select order_id, shop_id, address, status,
  created_at + case status
    when 'delivered' then interval '3 hours'
    when 'cancelled' then interval '30 minutes'
    else interval '5 minutes'
  end
from seed_orders
on conflict do nothing;

-- Every seeded order's total must equal its lines and its payment, or
-- nothing is kept (the exception rolls the whole run back).
do $$
declare
  bad int;
begin
  select count(*) into bad
  from public.orders o
  join public.payments p on p.order_id = o.id
  where p.razorpay_order_id like 'order\_seed39%'
    and (o.total_paise <> p.amount_paise
         or o.total_paise is distinct from (
           select sum(i.qty * i.unit_price_paise)
           from public.order_items i where i.order_id = o.id));
  if bad > 0 then
    raise exception '% seeded orders have a total that differs from their lines: nothing seeded.', bad;
  end if;
end;
$$;

-- Proof, printed by the CLI: how many seeded orders there are now.
select count(*) as seeded_orders
from public.payments
where razorpay_order_id like 'order\_seed39%';

commit;

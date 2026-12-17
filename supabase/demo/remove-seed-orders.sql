-- Step 39a: takes away the 10,000 seeded orders (supabase/demo/seed-orders.sql)
-- and nothing else. Run it with `npm run db:unseed-orders`.
--
-- The tag: a seeded order's payment has the Razorpay order id
-- 'order_seed39' + a number. Deleting the order deletes its items, payment
-- and delivery with it (their foreign keys cascade). No trigger fires on a
-- delete, so this sends no Realtime pings either. Runs as the database
-- owner: the app's own roles may not delete orders at all.
begin;

delete from public.orders o
using public.payments p
where p.order_id = o.id
  and p.razorpay_order_id like 'order\_seed39%';

-- Proof: none left.
select count(*) as seeded_orders_left
from public.payments
where razorpay_order_id like 'order\_seed39%';

commit;

-- The orders board lists paid orders by paid time, newest first. A payment
-- recorded late (its webhook was delayed and retried) keeps its real paid
-- time, so its order can land pages down, where nobody is looking. The
-- board therefore also reads the shop's paid orders that are still "New"
-- (delivery status 'placed'), whatever their paid time, longest waiting
-- first:
--   select ... from deliveries d
--   join orders o on o.id = d.order_id and o.shop_id = d.shop_id
--   where d.shop_id = $1 and d.status = 'placed' and o.paid_at is not null
--   order by d.updated_at, d.order_id limit 16
-- Without an index of its own that read walks the shop's whole history:
-- measured on 10,010 paid orders, 26 ms starting from the orders (every
-- order probed for its delivery) and 6 ms starting from the deliveries (a
-- scan of the table, every shop's rows).
--
-- This partial index holds only the deliveries still 'placed', in the
-- order the read wants, so the read starts from them and stops at 16:
-- 0.3 ms measured on the same data. A delivery leaves the index the moment
-- it is accepted or cancelled.
--
-- What it still holds: the 'placed' deliveries of checkouts that were never
-- paid (every order gets its delivery when it is placed). The read steps
-- over those, one primary-key lookup each, so its cost grows with a shop's
-- unpaid checkouts, not with its paid history.
create index deliveries_placed_idx
  on public.deliveries (shop_id, updated_at, order_id)
  where status = 'placed';

-- The orders board's "N new orders" counts arrivals that weren't refunded:
-- the shop's paid orders minus its refunded ones, now and when the owner
-- left the newest orders. The refunded count is read with every page:
--   select count(*) from payments p
--   where p.refund_reason is not null
--     and exists (select 1 from orders o where o.id = p.order_id
--                 and o.shop_id = $1 and o.paid_at is not null)
-- Refunds are rare, so this partial index holds only the refunded payments
-- and the count starts from them (a few rows, about 1 ms measured on
-- 10,007 paid orders) instead of probing a payment for every order of the
-- shop (26 ms, and growing with the history). refund_reason comes with
-- 20261224212000_refund_reason.
create index payments_refunded_order_id_idx on public.payments (order_id)
  where refund_reason is not null;

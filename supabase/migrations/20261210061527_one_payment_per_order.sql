-- Step 28b: one payments row (one Razorpay order) per order.
--
-- Starting a payment, in order (the checkout's server action, Step 28):
--   1. create_order gives back the order (new, or the saved one for a
--      repeated checkout key);
--   2. if the order already has a payments row, its Razorpay order is used
--      again: no second Razorpay order, no second row;
--   3. otherwise the server asks Razorpay for an order and saves the row.
-- Two "Pay" taps at once could both reach step 3. This constraint lets only
-- one row in; the other insert does nothing and that request reads the
-- saved row instead, so both taps open the same Razorpay order. (Its own
-- Razorpay order is left unused; Razorpay never charges an order nobody
-- pays.) Razorpay lets one order take several payment attempts (a failed
-- UPI try, then a card), so one row per order is enough.
--
-- payments had no rows when this was written. The unique constraint brings
-- its own index, so Step 26's plain index on order_id goes.

alter table public.payments
  add constraint payments_order_id_key unique (order_id);

drop index public.payments_order_id_idx;

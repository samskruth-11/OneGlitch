-- 24 Dec 2026: an order with a Razorpay order is always checked with
-- Razorpay before it's replaced, however old (a final review of the
-- change).
--
-- Migration checkout_flight_expiry let 'maybe' run out: once the order's
-- capture window and a day of webhook retries had passed, checkout_flight
-- said 'none' and place_order closed the order without asking Razorpay.
-- That reopened a double payment: a shopper pays, the page's check stays
-- pending, the tab closes, and the webhook fails for good (a wrong
-- secret, an amount mismatch); more than a day later the same cart's tap
-- closed the paid order and took a second payment.
--
-- So 'maybe' (ask Razorpay) lasts again for any unpaid order with a
-- Razorpay order. It can't hold a shopper up for good any more, which is
-- what the expiry was for:
--   - Razorpay's answer settles it: captured is paid (the cart's own order)
--     or gone past (another cart's); authorised waits only within its
--     capture window; older tries count as nothing (paymentsState).
--   - An order Razorpay doesn't know (another account or key) counts as
--     nothing (razorpay-payments.ts).
--   - Only a failed call (network, 5xx, timeout) fails closed, with "try
--     again in a minute": a passing problem.
-- place_order's skip list (migration checkout_flight_expiry) stays.

create or replace function public.checkout_flight(order_id uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when exists (select 1 from public.payments p
                 where p.order_id = checkout_flight.order_id
                   and p.status = 'paid') then 'paid'
    when not exists (select 1 from public.payments p
                     where p.order_id = checkout_flight.order_id) then 'none'
    when exists (select 1 from public.payment_windows w
                 where w.order_id = checkout_flight.order_id
                   and w.released_at is null
                   and w.open_until > now()) then 'window_open'
    else 'maybe'
  end;
$$;

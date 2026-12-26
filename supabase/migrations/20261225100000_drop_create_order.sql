-- The old checkout function, create_order, is dropped.
--
-- Since 20261224111000_place_order the app places orders with place_order
-- (by product id, one open order per cart). create_order was kept only so
-- the app deployed before that change kept working while the new one went
-- out; the site has run the new code since 24 Dec 2026, and nothing in the
-- app calls create_order.
--
-- Kept: orders.checkout_key (every order still has a unique one;
-- place_order makes a new id for each order) and default_cart_key, the
-- trigger that fills cart_key from checkout_key when an insert gives none
-- (orders written by hand, and the SQL checks, rely on it).
--
-- If an old browser tab still runs code from before 24 Dec, its server
-- action no longer exists in the deployed build, so it can't reach this
-- function either way.

drop function public.create_order(uuid, text, text, text, text, text, jsonb);

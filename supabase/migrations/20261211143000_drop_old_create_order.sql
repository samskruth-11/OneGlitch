-- Contract: drop create_order without an email (expand, then contract;
-- migration 20261211071930_customer_email added the new one next to it).
--
-- Safe now: the app's code, which calls the new create_order with
-- customer_email, is live (merged 11 Dec 2026), and both live orders placed
-- after the merge were saved with an email, i.e. through the new function.
-- From here a call without an email fails with "function does not exist"
-- instead of saving an order no receipt can be sent for.

drop function public.create_order(uuid, text, text, text, text, jsonb);

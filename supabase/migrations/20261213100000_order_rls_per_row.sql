-- Step 39b: the read policies on payments and order_items, checked per row.
--
-- Found with EXPLAIN ANALYZE on the live database after seeding 10,000
-- orders (Step 39a), signed in as Kesari Oven's owner: the board's first
-- page used the orders index (21 rows read), but the two policies below,
-- written as
--     order_id in (select o.id from public.orders o where o.shop_id in …)
-- made Postgres first collect EVERY order id of the shop into a hash
-- (10,005 ids, about 6.5 ms, once per policy) and then test each row
-- against it. That work grows with the shop's whole history, however
-- small the page: the opposite of keyset paging.
--
-- The same rule, written as a correlated EXISTS, asks only about the row
-- at hand: "is this row's order in one of my shops?", one primary-key
-- lookup on orders per row read (20 for a page). Who sees what is exactly
-- as before (migration 20261212110000_member_orders, and its checks);
-- supabase/tests/order_rls_per_row.checks.sql checks it again with this
-- step's own users.
--
-- orders' own policy still applies inside the subquery (RLS applies to
-- tables a policy reads), and orders' check is one hashed shop_members
-- lookup, the same as deliveries' policy.

drop policy "Members read their shops' payments" on public.payments;

create policy "Members read their shops' payments"
  on public.payments for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = payments.order_id
      and o.shop_id in (select m.shop_id from public.shop_members m
                        where m.user_id = (select auth.uid()))));

drop policy "Members read their shops' order items" on public.order_items;

create policy "Members read their shops' order items"
  on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and o.shop_id in (select m.shop_id from public.shop_members m
                        where m.user_id = (select auth.uid()))));

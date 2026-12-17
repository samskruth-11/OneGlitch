-- Step 32a: shop members see their shop's orders and move deliveries along.
--
-- Until now only the server (service_role) could touch the order tables.
-- The admin's orders board (Step 32) reads them in the browser as the
-- signed-in owner, so the database itself must decide what that owner gets:
--   - read: orders, order_items, payments, deliveries of shops they belong
--     to (shop_members), and only the columns the board shows (no
--     view_token: the customer's link key; no checkout_key);
--   - write: deliveries.status only, and only along the allowed path below.
-- Everything else stays the server's: orders are created by create_order,
-- payments are changed by the webhook.
--
-- "Their shops" is the same sub-select everywhere:
--   shop_id in (select shop_id from public.shop_members
--               where user_id = (select auth.uid()))
-- shop_members' own policy shows each user only their rows, and its index
-- (user_id, shop_id) answers it.
--
-- The delivery path (enforced by a trigger, for every role):
--   placed → confirmed → packed → out_for_delivery → delivered
--   any of the first four → cancelled;  delivered and cancelled are final.
-- And nothing moves forward until the order is paid (cancelling is always
-- possible before delivery), so a shop can't pack an order nobody paid for.
-- Setting the same status again is a no-op, allowed (a retried request).

-- Orders: the columns the board shows.
grant select (id, shop_id, customer_name, customer_phone, customer_email,
              total_paise, created_at)
  on public.orders to authenticated;

create policy "Members read their shops' orders"
  on public.orders for select to authenticated
  using (shop_id in (select m.shop_id from public.shop_members m
                     where m.user_id = (select auth.uid())));

-- Order items: no shop_id of their own, so through their order.
grant select (id, order_id, product_id, product_name, qty, unit_price_paise)
  on public.order_items to authenticated;

create policy "Members read their shops' order items"
  on public.order_items for select to authenticated
  using (order_id in (
    select o.id from public.orders o
    where o.shop_id in (select m.shop_id from public.shop_members m
                        where m.user_id = (select auth.uid()))));

-- Payments: whether and when it was paid; not Razorpay's ids.
grant select (id, order_id, status, amount_paise, created_at, paid_at)
  on public.payments to authenticated;

create policy "Members read their shops' payments"
  on public.payments for select to authenticated
  using (order_id in (
    select o.id from public.orders o
    where o.shop_id in (select m.shop_id from public.shop_members m
                        where m.user_id = (select auth.uid()))));

-- Deliveries: read all, change the status only.
grant select (order_id, shop_id, address, status, updated_at)
  on public.deliveries to authenticated;
grant update (status) on public.deliveries to authenticated;

create policy "Members read their shops' deliveries"
  on public.deliveries for select to authenticated
  using (shop_id in (select m.shop_id from public.shop_members m
                     where m.user_id = (select auth.uid())));

create policy "Members move their shops' deliveries"
  on public.deliveries for update to authenticated
  using (shop_id in (select m.shop_id from public.shop_members m
                     where m.user_id = (select auth.uid())))
  with check (shop_id in (select m.shop_id from public.shop_members m
                          where m.user_id = (select auth.uid())));

-- The path. The app shows only these moves (src/features/admin-orders/
-- delivery-path.ts, kept equal by its test); this is the guarantee.
create function public.allowed_delivery_moves(
  from_status public.delivery_status)
returns public.delivery_status[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select case from_status
    when 'placed' then array['confirmed', 'cancelled']
    when 'confirmed' then array['packed', 'cancelled']
    when 'packed' then array['out_for_delivery', 'cancelled']
    when 'out_for_delivery' then array['delivered', 'cancelled']
    else array[]::text[]
  end::public.delivery_status[];
$$;

-- security definer: it reads the order's payment, which a member may read
-- anyway, but service_role's own updates (tests, support) must pass the
-- same check without a payments policy of their own. It reads one row and
-- changes nothing but raising an error.
create function public.check_delivery_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = old.status then
    return new;
  end if;
  if not new.status = any (public.allowed_delivery_moves(old.status)) then
    raise exception 'A delivery can''t move from % to %.', old.status, new.status
      using errcode = 'P0001', hint = 'delivery_move_not_allowed';
  end if;
  if new.status <> 'cancelled' and not exists (
       select 1 from public.payments p
       where p.order_id = new.order_id and p.status = 'paid') then
    raise exception 'This order isn''t paid yet, so it can''t move to %.', new.status
      using errcode = 'P0001', hint = 'delivery_not_paid';
  end if;
  return new;
end;
$$;

create trigger deliveries_check_move
  before update of status on public.deliveries
  for each row
  execute function public.check_delivery_move();

revoke all on function public.check_delivery_move()
  from public, anon, authenticated, service_role;
revoke all on function public.allowed_delivery_moves(public.delivery_status)
  from public, anon;
grant execute on function public.allowed_delivery_moves(public.delivery_status)
  to authenticated, service_role;

-- Checks for migration 20261212110000_member_orders (Step 32a).
-- Run on the hosted database inside a transaction that is always rolled
-- back (npm run db:trial). Each check raises an error when it fails, so
-- reaching the last line means every check passed.

-- 1. Signed-in users get column grants only: what the board shows, never
--    the customer's link key or Razorpay's ids; on deliveries they may
--    change the status and nothing else. anon still gets nothing.
do $$
declare c text;
begin
  foreach c in array array['id', 'customer_name', 'customer_phone',
                           'total_paise', 'created_at'] loop
    assert has_column_privilege('authenticated', 'public.orders', c, 'select'),
      format('authenticated cannot read orders.%s', c);
  end loop;
  -- Not the customer's email: it's for the receipt, not the board
  -- (migration 20261215130000_members_no_customer_email). That
  -- migration is pushed only once the board that no longer asks for the
  -- column is live; until then this fails on the live schema, on purpose.
  assert not has_column_privilege('authenticated', 'public.orders', 'customer_email', 'select'),
    'authenticated can read orders.customer_email';
  assert not has_column_privilege('authenticated', 'public.orders', 'view_token', 'select'),
    'authenticated can read view_token';
  assert not has_column_privilege('authenticated', 'public.orders', 'checkout_key', 'select'),
    'authenticated can read checkout_key';
  assert not has_column_privilege('authenticated', 'public.payments', 'razorpay_payment_id', 'select'),
    'authenticated can read razorpay_payment_id';
  assert has_column_privilege('authenticated', 'public.deliveries', 'status', 'update'),
    'authenticated cannot update deliveries.status';
  assert not has_column_privilege('authenticated', 'public.deliveries', 'address', 'update'),
    'authenticated can update deliveries.address';
  assert not has_any_column_privilege('anon', 'public.orders', 'select'),
    'anon can read orders';
  assert not has_table_privilege('authenticated', 'public.orders', 'insert'),
    'authenticated can insert orders';
end $$;

-- Two made-up owners: C runs Kesari Oven, D runs Tulasi Kirana (ids unlike
-- shop_members.checks.sql's: every checks file shares one transaction).
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000c', 'member-c@example.com'),
  ('00000000-0000-4000-8000-00000000000d', 'member-d@example.com');
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-4000-8000-00000000000c' from public.shops
where slug = 'kesari-oven';
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-4000-8000-00000000000d' from public.shops
where slug = 'tulasi-kirana';

-- Three test orders as checkout saves them: Kesari paid, Kesari unpaid,
-- Tulasi paid. Their ids go in settings for the checks below.
set local role service_role;
do $$
declare
  kesari uuid := (select id from public.shops where slug = 'kesari-oven');
  tulasi uuid := (select id from public.shops where slug = 'tulasi-kirana');
  o uuid;
  i int := 0;
  shop uuid;
begin
  foreach shop in array array[kesari, kesari, tulasi] loop
    i := i + 1;
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), shop, 'Test Customer', '9876543210',
            'test@example.com', 5000)
    returning id into o;
    insert into public.order_items (order_id, product_name, qty, unit_price_paise)
    values (o, '{"en": "Toor dal"}', 1, 5000);
    insert into public.deliveries (order_id, shop_id, address)
    values (o, shop, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_MemberChk' || i, 5000);
    perform set_config('thela.order' || i, o::text, true);
  end loop;
  -- Orders 1 and 3 paid, through the webhook's own function.
  perform public.record_razorpay_event('evt_MemberChk1', 'payment.captured',
    'order_MemberChk1', 'pay_MemberChk1', 5000);
  perform public.record_razorpay_event('evt_MemberChk3', 'payment.captured',
    'order_MemberChk3', 'pay_MemberChk3', 5000);
end $$;
reset role;

-- Signed in as C (Kesari Oven).
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000c", "role": "authenticated"}', true);

-- 2. C sees Kesari's two test orders, with items, payments and deliveries,
--    and not Tulasi's.
do $$
declare
  mine uuid[] := array[current_setting('thela.order1')::uuid,
                       current_setting('thela.order2')::uuid];
  theirs uuid := current_setting('thela.order3')::uuid;
begin
  assert (select count(*) from public.orders where id = any (mine)) = 2,
    'C does not see both Kesari orders';
  assert not exists (select 1 from public.orders where id = theirs),
    'C sees a Tulasi order';
  assert (select count(*) from public.order_items where order_id = any (mine)) = 2,
    'C does not see the items';
  assert (select count(*) from public.payments where order_id = any (mine)) = 2,
    'C does not see the payments';
  assert (select count(*) from public.deliveries where order_id = any (mine)) = 2,
    'C does not see the deliveries';
  assert not exists (select 1 from public.order_items where order_id = theirs),
    'C sees a Tulasi order item';
  assert not exists (select 1 from public.deliveries where shop_id <> (
    select id from public.shops where slug = 'kesari-oven')),
    'C sees another shop''s delivery';
  begin
    perform view_token from public.orders limit 1;
    assert false, 'C read view_token';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 3. The path: the paid order moves one step at a time; skipping, going
--    back, or moving an unpaid order forward is refused; cancelling the
--    unpaid one works and is final; the same status again is a no-op.
do $$
declare
  paid uuid := current_setting('thela.order1')::uuid;
  unpaid uuid := current_setting('thela.order2')::uuid;
  n int;
  refusal text;
begin
  update public.deliveries set status = 'confirmed' where order_id = paid;
  get diagnostics n = row_count;
  assert n = 1, 'C could not confirm a paid order';
  update public.deliveries set status = 'confirmed' where order_id = paid;

  begin
    update public.deliveries set status = 'delivered' where order_id = paid;
    assert false, 'confirmed → delivered was allowed';
  exception when raise_exception then
    get stacked diagnostics refusal = pg_exception_hint;
    assert refusal = 'delivery_move_not_allowed', refusal;
  end;

  begin
    update public.deliveries set status = 'placed' where order_id = paid;
    assert false, 'confirmed → placed was allowed';
  exception when raise_exception then null;
  end;

  begin
    update public.deliveries set status = 'confirmed' where order_id = unpaid;
    assert false, 'an unpaid order was confirmed';
  exception when raise_exception then
    get stacked diagnostics refusal = pg_exception_hint;
    assert refusal = 'delivery_not_paid', refusal;
  end;

  update public.deliveries set status = 'cancelled' where order_id = unpaid;
  begin
    update public.deliveries set status = 'confirmed' where order_id = unpaid;
    assert false, 'a cancelled order moved again';
  exception when raise_exception then null;
  end;

  assert (select status from public.deliveries where order_id = paid) = 'confirmed',
    'the paid order is not confirmed';
end $$;

-- 4. C can't touch Tulasi's delivery (RLS hides the row: nothing updated)
--    or change an address.
do $$
declare n int;
begin
  update public.deliveries set status = 'cancelled'
  where order_id = current_setting('thela.order3')::uuid;
  get diagnostics n = row_count;
  assert n = 0, 'C cancelled a Tulasi order';
  begin
    update public.deliveries set address = '1 Other Road, Hubli 580020'
    where order_id = current_setting('thela.order1')::uuid;
    assert false, 'C changed an address';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 5. Signed in as D (Tulasi Kirana): none of Kesari's orders.
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000d", "role": "authenticated"}', true);
do $$
begin
  assert not exists (select 1 from public.orders
    where id in (current_setting('thela.order1')::uuid,
                 current_setting('thela.order2')::uuid)),
    'D sees a Kesari order';
  assert exists (select 1 from public.orders
    where id = current_setting('thela.order3')::uuid),
    'D does not see their own order';
end $$;

-- 6. Signed out: refused outright.
reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.orders limit 1;
    assert false, 'anon read orders';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select set_config('request.jwt.claims', '', true);

select 'member_orders: all 6 checks passed' as result;

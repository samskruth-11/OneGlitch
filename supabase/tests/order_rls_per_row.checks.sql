-- Checks for migration 20261213100000_order_rls_per_row (Step 39b): the
-- rewritten read policies on payments and order_items still show a member
-- their own shop's rows and nothing else. Run inside one rolled-back
-- transaction with every other checks file (npm run db:trial), so: this
-- step's own user ids (…039001, …039002), its own rows, and counts taken
-- only for those rows.

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000039001', 'rls-row-a@example.com'),
  ('00000000-0000-0000-0000-000000039002', 'rls-row-b@example.com');
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-0000-0000-000000039001' from public.shops
where slug = 'kesari-oven';
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-0000-0000-000000039002' from public.shops
where slug = 'tulasi-kirana';

-- One order for each shop, with one item and one payment.
do $$
declare
  shop text;
  o uuid;
begin
  foreach shop in array array['kesari-oven', 'tulasi-kirana'] loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    select gen_random_uuid(), s.id, 'Row Check', '9000039001',
      'row-check@example.com', 4000
    from public.shops s where s.slug = shop
    returning id into o;
    insert into public.order_items (order_id, product_name, qty, unit_price_paise)
    values (o, '{"en": "Ladi pav"}', 1, 4000);
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_RowChk' || replace(shop, '-', ''), 4000);
    perform set_config('thela.rls_row.' || replace(shop, '-', '_'), o::text, true);
  end loop;
end $$;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-000000039001", "role": "authenticated"}', true);

-- 1. Kesari's member sees Kesari's item and payment, not Tulasi's.
do $$
declare
  mine uuid := current_setting('thela.rls_row.kesari_oven')::uuid;
  theirs uuid := current_setting('thela.rls_row.tulasi_kirana')::uuid;
begin
  assert (select count(*) from public.order_items where order_id = mine) = 1,
    'member does not see their own order item';
  assert (select count(*) from public.payments where order_id = mine) = 1,
    'member does not see their own payment';
  assert not exists (select 1 from public.order_items where order_id = theirs),
    'member sees another shop''s order item';
  assert not exists (select 1 from public.payments where order_id = theirs),
    'member sees another shop''s payment';
end $$;

-- 2. And the other way round for Tulasi's member.
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-000000039002", "role": "authenticated"}', true);
do $$
begin
  assert not exists (select 1 from public.payments
    where order_id = current_setting('thela.rls_row.kesari_oven')::uuid),
    'Tulasi''s member sees a Kesari payment';
  assert exists (select 1 from public.payments
    where order_id = current_setting('thela.rls_row.tulasi_kirana')::uuid),
    'Tulasi''s member does not see their own payment';
end $$;

reset role;
select 'order_rls_per_row checks passed' as result;

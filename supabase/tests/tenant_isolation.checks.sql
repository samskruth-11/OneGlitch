-- One shop never sees another's data: checks over the whole schema, not one
-- feature. The other checks files test each feature's own rules; this one
-- catches what a later migration might forget (a table without RLS, a grant
-- too many, a function left open), because it lists what the public roles
-- may do and fails on anything that isn't on the list.
--
-- Adding a table or a function that browsers may use? Add it to the list in
-- check 2 or 3, on purpose. Run inside one rolled-back transaction with
-- every other checks file (npm run db:trial).

-- 1. Row Level Security is on for every table in the API's schema, and the
--    public roles can't even look inside `private`.
do $$
declare found text;
begin
  select string_agg(c.relname, ', ') into found
  from pg_class c
  where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('r', 'p') and not c.relrowsecurity;
  assert found is null, format('RLS is off on: %s', found);
  -- A view runs as its owner and skips RLS unless told otherwise; there are
  -- none, so a new one has to be thought about here.
  select string_agg(c.relname, ', ') into found
  from pg_class c
  where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('v', 'm', 'f');
  assert found is null, format('a view RLS may not cover: %s', found);
  assert not has_schema_privilege('anon', 'private', 'usage')
    and not has_schema_privilege('authenticated', 'private', 'usage'),
    'a public role can use the private schema';
end $$;

-- 2. What signed-out (anon) and signed-in (authenticated) visitors may do to
--    each table, on any column. Nobody has delete, truncate, references,
--    trigger or maintain: truncate would empty a table whatever its RLS says.
do $$
declare found text;
begin
  with allowed (role, tbl, privs) as (values
    ('anon', 'shops', 'select'),
    ('anon', 'categories', 'select'),
    ('anon', 'products', 'select'),
    ('authenticated', 'shops', 'select'),
    ('authenticated', 'categories', 'select'),
    ('authenticated', 'products', 'insert,select,update'),
    ('authenticated', 'shop_members', 'select'),
    ('authenticated', 'orders', 'select'),
    ('authenticated', 'order_items', 'select'),
    ('authenticated', 'payments', 'select'),
    ('authenticated', 'deliveries', 'select,update')
  ), actual as (
    select r.role, c.relname::text as tbl,
      (select string_agg(p, ',' order by p) from (
        select p from unnest(array['select', 'insert', 'update', 'references']) p
        where has_any_column_privilege(r.role, c.oid, p)
        union all
        select p
        from unnest(array['delete', 'truncate', 'trigger', 'maintain']) p
        where has_table_privilege(r.role, c.oid, p)
      ) granted) as privs
    from pg_class c
    cross join (values ('anon'), ('authenticated')) r (role)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  )
  select string_agg(format('%s on %s: %s (expected %s)', role, tbl,
    coalesce(a.privs, 'nothing'), coalesce(w.privs, 'nothing')), '; '
    order by tbl, role) into found
  from actual a full join allowed w using (role, tbl)
  where a.privs is distinct from w.privs;
  assert found is null, format('grants differ from the list: %s', found);
end $$;

-- 3. The functions they may call.
do $$
declare found text;
begin
  with allowed (role, fn) as (values
    ('anon', 'has_english_name'), -- used by the tables' own CHECK rules
    ('authenticated', 'has_english_name'),
    ('authenticated', 'allowed_delivery_moves'),
    ('authenticated', 'shop_topic')
  ), actual as (
    select r.role, p.proname::text as fn
    from pg_proc p
    cross join (values ('anon'), ('authenticated')) r (role)
    where p.pronamespace = 'public'::regnamespace
      and has_function_privilege(r.role, p.oid, 'execute')
  )
  select string_agg(format('%s: %s', role, fn), '; ' order by role, fn)
  into found
  from actual a
  where not exists (select 1 from allowed w
                    where w.role = a.role and w.fn = a.fn);
  assert found is null, format('functions open to a public role: %s', found);
end $$;

-- A member of Tulasi Kirana only, a signed-in user with no shop, and one
-- order in each of two shops. Kesari Oven also has every order the live
-- site ever took there, and the member must see none of them.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000043001', 'tenant-a@example.com'),
  ('00000000-0000-4000-8000-000000043002', 'tenant-none@example.com');
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-4000-8000-000000043001' from public.shops
where slug = 'tulasi-kirana';
do $$
declare
  s record;
  o uuid;
begin
  for s in select id, slug from public.shops
           where slug in ('kesari-oven', 'tulasi-kirana') loop
    insert into public.orders (checkout_key, shop_id, customer_name,
      customer_phone, customer_email, total_paise)
    values (gen_random_uuid(), s.id, 'Tenant Check', '9000043001',
            'tenant-check@example.com', 4000)
    returning id into o;
    insert into public.order_items (order_id, product_name, qty, unit_price_paise)
    values (o, '{"en": "Ladi pav"}', 1, 4000);
    insert into public.deliveries (order_id, shop_id, address)
    values (o, s.id, '12 Test Road, Hubli 580020');
    insert into public.payments (order_id, razorpay_order_id, amount_paise)
    values (o, 'order_TenantChk' || replace(s.slug, '-', ''), 4000);
  end loop;
end $$;

-- 4. The member reads every order table with no filter at all, as a
--    hand-written request would, and gets their own shop's rows only.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-000000043001", "role": "authenticated"}', true);
do $$
declare mine uuid := (select id from public.shops where slug = 'tulasi-kirana');
begin
  assert exists (select 1 from public.orders where customer_phone = '9000043001'),
    'the member does not see their own order';
  assert not exists (select 1 from public.orders where shop_id <> mine),
    'the member sees another shop''s order';
  assert not exists (select 1 from public.deliveries where shop_id <> mine),
    'the member sees another shop''s delivery';
  assert not exists (select 1 from public.shop_members where shop_id <> mine),
    'the member sees another shop''s members';
  -- These two have no shop of their own: every row must belong to an order
  -- the member may see.
  assert exists (select 1 from public.order_items)
    and not exists (select 1 from public.order_items i
                    where i.order_id not in (select id from public.orders)),
    'the member sees another shop''s order items, or none of their own';
  assert exists (select 1 from public.payments)
    and not exists (select 1 from public.payments p
                    where p.order_id not in (select id from public.orders)),
    'the member sees another shop''s payments, or none of their own';
end $$;

-- 5. Signed in but a member of no shop: nothing.
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-000000043002", "role": "authenticated"}', true);
do $$
declare t text; seen boolean;
begin
  foreach t in array array['orders', 'order_items', 'payments', 'deliveries',
                           'shop_members'] loop
    execute format('select exists (select 1 from public.%I)', t) into seen;
    assert not seen, format('a user with no shop sees %s', t);
  end loop;
end $$;

-- 6. Access ends with the membership, not with the session: removed from
--    the shop, the same signed-in member sees nothing.
reset role;
delete from public.shop_members
where user_id = '00000000-0000-4000-8000-000000043001';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-000000043001", "role": "authenticated"}', true);
do $$
declare t text; seen boolean;
begin
  foreach t in array array['orders', 'order_items', 'payments', 'deliveries',
                           'shop_members'] loop
    execute format('select exists (select 1 from public.%I)', t) into seen;
    assert not seen, format('a removed member still sees %s', t);
  end loop;
end $$;

reset role;
select set_config('request.jwt.claims', '', true);

select 'tenant_isolation: all 6 checks passed' as result;

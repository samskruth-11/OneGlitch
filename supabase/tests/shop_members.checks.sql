-- Checks for migration 20261212100000_shop_members (Step 31a).
-- Run on the hosted database inside a transaction that is always rolled
-- back (npm run db:trial; see create_orders.checks.sql). Each check raises
-- an error when it fails, so reaching the last line means every check passed.

-- 1. RLS is on, and the API roles get only what the admin needs: signed-in
--    users may read; nobody may write through the API; anon gets nothing.
do $$
declare p text;
begin
  assert (select relrowsecurity from pg_class
          where oid = 'public.shop_members'::regclass), 'RLS is off';
  foreach p in array array['select', 'insert', 'update', 'delete',
                           'truncate', 'references', 'trigger'] loop
    assert not has_table_privilege('anon', 'public.shop_members', p),
      format('anon has %s', p);
    assert not has_table_privilege('service_role', 'public.shop_members', p),
      format('service_role has %s', p);
    assert has_table_privilege('authenticated', 'public.shop_members', p)
      = (p = 'select'), format('authenticated: wrong %s', p);
  end loop;
end $$;

-- Two made-up users: A runs Kesari Oven, B runs Tulasi Kirana. Real rows in
-- auth.users (the foreign key needs them), gone at the rollback.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'member-a@example.com'),
  ('00000000-0000-4000-8000-00000000000b', 'member-b@example.com');
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-4000-8000-00000000000a' from public.shops
where slug = 'kesari-oven';
insert into public.shop_members (shop_id, user_id, role)
select id, '00000000-0000-4000-8000-00000000000b', 'staff' from public.shops
where slug = 'tulasi-kirana';

-- 2. Signed in as A: A sees A's membership, as owner (the default role),
--    and not B's.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}',
  true);
do $$
begin
  assert (select count(*) from public.shop_members) = 1,
    format('A sees %s memberships', (select count(*) from public.shop_members));
  assert (select s.slug from public.shop_members m
          join public.shops s on s.id = m.shop_id) = 'kesari-oven',
    'A sees the wrong shop';
  assert (select role from public.shop_members) = 'owner', 'A is not owner';
end $$;

-- 3. A can't add themself to another shop through the API.
do $$
begin
  begin
    insert into public.shop_members (shop_id, user_id)
    select id, '00000000-0000-4000-8000-00000000000a' from public.shops
    where slug = 'mallige-flowers';
    assert false, 'a member added themself to a shop';
  exception when insufficient_privilege then
    null; -- refused, as it should be
  end;
end $$;

-- 4. Signed out (anon): no access at all.
reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.shop_members;
    assert false, 'anon read shop_members';
  exception when insufficient_privilege then
    null;
  end;
end $$;

reset role;
select set_config('request.jwt.claims', '', true);

select 'shop_members: all 4 checks passed' as result;

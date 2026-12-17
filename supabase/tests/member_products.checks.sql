-- Checks for migration 20261212120000_member_products (Step 33a).
-- Run on the hosted database inside a transaction that is always rolled
-- back (npm run db:trial). Each check raises an error when it fails, so
-- reaching the last line means every check passed.
--
-- Not checkable in SQL: the bucket's size and type limits are enforced by
-- the Storage server on upload, not by the database; check 2 checks the
-- bucket says them.

-- 1. Grants: everyone reads products; signed-in users may insert and update
--    only the form's columns, never move a product to another shop, never
--    delete; anon writes nothing. The stray default grants are gone.
do $$
declare c text;
begin
  foreach c in array array['shop_id', 'category_id', 'slug', 'name',
                           'price_paise', 'image_path', 'in_stock'] loop
    assert has_column_privilege('authenticated', 'public.products', c, 'insert'),
      format('authenticated cannot insert products.%s', c);
  end loop;
  foreach c in array array['category_id', 'slug', 'name', 'price_paise',
                           'image_path', 'in_stock'] loop
    assert has_column_privilege('authenticated', 'public.products', c, 'update'),
      format('authenticated cannot update products.%s', c);
  end loop;
  foreach c in array array['id', 'shop_id', 'description', 'created_at',
                           'updated_at'] loop
    assert not has_column_privilege('authenticated', 'public.products', c, 'update'),
      format('authenticated can update products.%s', c);
  end loop;
  foreach c in array array['delete', 'truncate', 'references', 'trigger'] loop
    assert not has_table_privilege('authenticated', 'public.products', c),
      format('authenticated has %s on products', c);
    assert not has_table_privilege('anon', 'public.products', c),
      format('anon has %s on products', c);
  end loop;
  assert not has_any_column_privilege('anon', 'public.products', 'insert'),
    'anon can insert products';
  assert not has_any_column_privilege('anon', 'public.products', 'update'),
    'anon can update products';
  assert has_table_privilege('anon', 'public.products', 'select'),
    'anon cannot read products';
end $$;

-- 2. The bucket's limits: 1 MB, four image types.
do $$
begin
  assert (select file_size_limit from storage.buckets
          where id = 'product-images') = 1048576, 'wrong size limit';
  assert (select allowed_mime_types from storage.buckets
          where id = 'product-images')
         = array['image/avif', 'image/webp', 'image/jpeg', 'image/png'],
    'wrong image types';
end $$;

-- Two made-up owners: E runs Kesari Oven, F runs Tulasi Kirana. Their ids
-- end in 331/332 (Step 33), unlike every other checks file's: they all
-- share one transaction.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000331', 'member-331@example.com'),
  ('00000000-0000-4000-8000-000000000332', 'member-332@example.com');
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-4000-8000-000000000331' from public.shops
where slug = 'kesari-oven';
insert into public.shop_members (shop_id, user_id)
select id, '00000000-0000-4000-8000-000000000332' from public.shops
where slug = 'tulasi-kirana';
-- Where the catalogue webhook's queue stands now (for check 7).
select set_config('thela.queue_before',
  (select coalesce(max(id), 0) from net.http_request_queue)::text, true);

-- 3. Signed in as E: E adds a product to Kesari Oven, then edits it. (Its
--    own row, not a seed one: create_orders.checks.sql deletes "some Kesari
--    product" earlier in the same transaction.)
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-4000-8000-000000000331", "role": "authenticated"}',
  true);
do $$
declare
  kesari uuid := (select id from public.shops where slug = 'kesari-oven');
  n int;
begin
  insert into public.products (shop_id, category_id, slug, name, price_paise,
                               image_path, in_stock)
  values (kesari,
          (select id from public.categories where shop_id = kesari limit 1),
          'member-check-bun', '{"en": "Member check bun"}', 2500,
          'kesari-oven/00000000-0000-4000-8000-000000000001.webp', true);
  update public.products set price_paise = price_paise + 100, in_stock = false
  where shop_id = kesari and slug = 'member-check-bun';
  get diagnostics n = row_count;
  assert n = 1, format('E edited %s Kesari products, not 1', n);
  assert (select price_paise from public.products
          where slug = 'member-check-bun') = 2600, 'the edit did not stick';
end $$;

-- 4. E can't add to or change another shop: the insert is refused, the
--    update finds no rows.
do $$
declare
  tulasi uuid := (select id from public.shops where slug = 'tulasi-kirana');
  n int;
begin
  begin
    insert into public.products (shop_id, slug, name, price_paise)
    values (tulasi, 'member-check-x', '{"en": "X"}', 100);
    assert false, 'E added a product to Tulasi Kirana';
  exception when insufficient_privilege then null;
  end;
  update public.products set price_paise = 1 where shop_id = tulasi;
  get diagnostics n = row_count;
  assert n = 0, format('E edited %s Tulasi products', n);
end $$;

-- 5. In E's own shop, the rules still hold: no moving a product to another
--    shop, no other shop's category, no photo from another shop's folder,
--    no badly formed photo path, no delete.
do $$
declare
  kesari uuid := (select id from public.shops where slug = 'kesari-oven');
  tulasi uuid := (select id from public.shops where slug = 'tulasi-kirana');
begin
  begin
    update public.products set shop_id = tulasi where slug = 'member-check-bun';
    assert false, 'E moved a product to another shop';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.products (shop_id, category_id, slug, name, price_paise)
    values (kesari,
            (select id from public.categories where shop_id = tulasi limit 1),
            'member-check-y', '{"en": "Y"}', 100);
    assert false, 'E used another shop''s category';
  exception when foreign_key_violation then null;
  end;
  begin
    update public.products set image_path = 'tulasi-kirana/toor-dal-1kg.avif'
    where slug = 'member-check-bun';
    assert false, 'E used a photo from another shop''s folder';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.products set image_path = 'kesari-oven/bun.gif'
    where slug = 'member-check-bun';
    assert false, 'E saved a .gif photo path';
  exception when check_violation then null;
  end;
  begin
    delete from public.products where slug = 'member-check-bun';
    assert false, 'E deleted a product';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 6. Photos: E uploads into Kesari Oven's folder only, images only, one
--    folder deep, lowercase names; E can't list, replace or see files.
do $$
declare
  bad text;
  n int;
begin
  insert into storage.objects (bucket_id, name)
  values ('product-images', 'kesari-oven/00000000-0000-4000-8000-000000000002.webp');
  foreach bad in array array[
    'tulasi-kirana/00000000-0000-4000-8000-000000000003.webp', -- other shop
    'kesari-oven/00000000-0000-4000-8000-000000000004.gif',    -- not an image type
    'kesari-oven/nested/photo.webp',                           -- too deep
    'kesari-oven/Photo.JPG',                                   -- not lowercase
    'photo.webp'                                               -- no folder
  ] loop
    begin
      insert into storage.objects (bucket_id, name)
      values ('product-images', bad);
      assert false, format('E uploaded %s', bad);
    exception when insufficient_privilege then null;
    end;
  end loop;
  assert (select count(*) from storage.objects
          where bucket_id = 'product-images') = 0, 'E can list photos';
  update storage.objects set name = 'kesari-oven/renamed.webp'
  where bucket_id = 'product-images';
  get diagnostics n = row_count;
  assert n = 0, 'E replaced a photo';
end $$;

-- 7. Signed out (anon): reads, but writes nothing.
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$
begin
  assert (select count(*) from public.products) > 0, 'anon reads no products';
  begin
    insert into public.products (shop_id, slug, name, price_paise)
    select id, 'anon-check', '{"en": "A"}', 100 from public.shops limit 1;
    assert false, 'anon added a product';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
    values ('product-images', 'kesari-oven/anon-check.webp');
    assert false, 'anon uploaded a photo';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 8. E's edits queued the catalogue webhook for Kesari Oven, like any
--    other change (skipped where Vault has no webhook, e.g. a fresh copy).
reset role;
do $$
begin
  if (select count(*) from vault.decrypted_secrets
      where name in ('catalogue_webhook_url', 'catalogue_webhook_secret')) < 2 then
    raise notice 'member_products: no catalogue webhook in Vault, check 8 skipped';
    return;
  end if;
  assert exists (
    select 1 from net.http_request_queue
    where id > current_setting('thela.queue_before')::bigint
      and convert_from(body, 'utf8') like '%"kesari-oven"%'
  ), 'member edits did not queue the catalogue webhook';
end $$;

select 'member_products: all 8 checks passed' as result;

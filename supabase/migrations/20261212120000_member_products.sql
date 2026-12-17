-- Step 33a: shop members add and edit their own shops' products, and upload
-- product photos into their own shop's folder.
--
-- How a product save reaches the database (the admin, Step 33):
--   1. The owner picks a photo. The browser uploads it straight to Storage
--      as <shop-slug>/<random id>.<ext>, signed in as the owner, so the
--      storage.objects policy below decides: their shop's folder only, image
--      extensions only. The bucket itself refuses other types and anything
--      over 1 MB (Storage checks file_size_limit and allowed_mime_types on
--      every upload, before the file is stored).
--   2. The form posts to a server action, which checks everything again and
--      writes through the session client, as the owner, so the products
--      policies below decide: their shops only, and a photo path inside
--      their shop's folder.
--   3. The catalogue webhook's triggers (Step 22) fire for these writes
--      like any other, so the storefront's cache for that shop expires.
--      The trigger function is security definer: it reads Vault and queues
--      the request whoever the writer is.
--
-- Not given: delete. A product that's gone stops matching old orders' links
-- and carts; "Out of stock" hides it from buying instead. Photos can't be
-- listed, replaced or deleted through the API either: every upload is a new
-- file, so a cached photo never changes under its URL. Replaced photos stay
-- in the bucket (cleaning them up is a later job).

-- Products: grants -----------------------------------------------------------

-- Step 8 created products when new tables still gave the API roles
-- TRUNCATE, REFERENCES and TRIGGER by default (see create_orders). The API
-- can't call those, but TRUNCATE ignores RLS, so start from nothing.
revoke all on public.products from anon, authenticated;
grant select on public.products to anon, authenticated;

-- Column grants: a member writes what the product form edits, nothing else.
-- Not id or the timestamps (the database sets them), never shop_id on an
-- update (a product can't move to another shop), and not description until
-- the admin edits it.
grant insert (shop_id, category_id, slug, name, price_paise, image_path, in_stock)
  on public.products to authenticated;
grant update (category_id, slug, name, price_paise, image_path, in_stock)
  on public.products to authenticated;

-- Products: rows -------------------------------------------------------------

-- A photo path is <shop-slug>/<file>.<image extension>, lowercase, one
-- folder deep: what the seed has and what the admin uploads. Checked for
-- every writer, the seed and scripts too. NULL (no photo) passes.
alter table public.products
  add constraint products_image_path_format check (
    image_path ~ '^[a-z0-9]+(-[a-z0-9]+)*/[a-z0-9]+(-[a-z0-9]+)*\.(avif|webp|jpg|jpeg|png)$'
  );

-- "Is this one of my shops?" works because shop_members shows each user
-- only their own rows (Step 31a). (select auth.uid()) is worked out once
-- per statement, not once per row. The category needs no policy: products'
-- two-column foreign key already refuses another shop's category.
create policy "Members add products to their shops"
  on public.products
  for insert
  to authenticated
  with check (
    shop_id in (select m.shop_id from public.shop_members m
                where m.user_id = (select auth.uid()))
    and (image_path is null
         or split_part(image_path, '/', 1)
            = (select s.slug from public.shops s where s.id = products.shop_id))
  );

-- using: which rows a member may change (their shops'; others are simply
-- not found). with check: what the row may look like afterwards.
create policy "Members edit their shops' products"
  on public.products
  for update
  to authenticated
  using (
    shop_id in (select m.shop_id from public.shop_members m
                where m.user_id = (select auth.uid()))
  )
  with check (
    shop_id in (select m.shop_id from public.shop_members m
                where m.user_id = (select auth.uid()))
    and (image_path is null
         or split_part(image_path, '/', 1)
            = (select s.slug from public.shops s where s.id = products.shop_id))
  );

-- Photos ---------------------------------------------------------------------

-- The bucket's own limits, set again here so this migration states every
-- rule an owner's upload meets (Step 20 created the bucket with them).
update storage.buckets
set file_size_limit = 1048576, -- 1 MB; the admin shrinks big photos first
    allowed_mime_types = array['image/avif', 'image/webp', 'image/jpeg', 'image/png']
where id = 'product-images';

-- Upload only: an insert policy is all Storage needs for a new file
-- (overwriting would also need select and update, which nobody gets).
-- The name must be <one of my shops' slugs>/<lowercase name>.<image ext>.
create policy "Members upload photos to their shops' folders"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and name ~ '^[a-z0-9]+(-[a-z0-9]+)*/[a-z0-9]+(-[a-z0-9]+)*\.(avif|webp|jpg|jpeg|png)$'
    and (storage.foldername(name))[1] in (
      select s.slug
      from public.shops s
      join public.shop_members m on m.shop_id = s.id
      where m.user_id = (select auth.uid())
    )
  );

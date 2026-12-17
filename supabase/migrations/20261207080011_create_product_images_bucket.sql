-- Step 20: a Storage bucket for product photos, at
-- product-images/<shop-slug>/<product-slug>.avif.
--
-- Public bucket: anyone can view a photo by its URL
-- (/storage/v1/object/public/product-images/...), which the storefront and
-- next/image need, with no sign-in. "Public" covers reading one file by its
-- path only: listing the bucket's files and uploading still go through RLS on
-- storage.objects, and this migration adds no policy there, so the API roles
-- (anon, authenticated) can't list, upload, change or delete anything. Only
-- the secret key (service_role, server-side) can upload until owners get
-- their own upload policy in Step 33.
--
-- Limits checked by Storage on every upload: images only, 1 MB at most (the
-- demo photos are 43–146 KB).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  1048576,
  array['image/avif', 'image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do nothing;

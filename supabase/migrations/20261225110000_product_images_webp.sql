-- The product photos move from AVIF to WebP originals (DECISIONS 2026-12-25):
-- Vercel's image optimiser returns AVIF files unchanged, at full size, but
-- does shrink WebP. The WebP files sit next to the AVIF ones, under the same
-- names, so this only changes which one each product points at.
--
-- Only the seed's own paths (<shop>/<product>.avif) change, and only where
-- the WebP file is in the bucket, so no product can lose its photo. Running
-- it again changes nothing. The catalogue trigger tells the site as usual.
update public.products as p
set image_path = s.slug || '/' || p.slug || '.webp'
from public.shops as s
where s.id = p.shop_id
  and p.image_path = s.slug || '/' || p.slug || '.avif'
  and exists (
    select 1
    from storage.objects as o
    where o.bucket_id = 'product-images'
      and o.name = s.slug || '/' || p.slug || '.webp'
  );

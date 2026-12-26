-- Checks for 20261225110000_product_images_webp: no product points at one of
-- the old AVIF originals (Vercel sends those at full size), and every photo a
-- product points at is really in the bucket.
do $$
declare
  found text;
begin
  select string_agg(p.image_path, ', ') into found
  from public.products as p
  join public.shops as s on s.id = p.shop_id
  where p.image_path = s.slug || '/' || p.slug || '.avif';
  if found is not null then
    raise exception 'FAIL: products still on AVIF originals: %', found;
  end if;

  -- Other checks' made-up products live in this same transaction, so only
  -- the shops the seed made are looked at.
  select string_agg(p.image_path, ', ') into found
  from public.products as p
  join public.shops as s on s.id = p.shop_id
  where s.slug in ('kesari-oven', 'tulasi-kirana', 'mallige-flowers')
    and p.image_path = s.slug || '/' || p.slug || '.webp'
    and not exists (
      select 1
      from storage.objects as o
      where o.bucket_id = 'product-images' and o.name = p.image_path
    );
  if found is not null then
    raise exception 'FAIL: photos missing from the bucket: %', found;
  end if;
end $$;

select 'product_images_webp: all checks passed' as result;

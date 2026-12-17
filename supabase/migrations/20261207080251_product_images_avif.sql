-- Step 20: the product photos were made as AVIF, not WebP (DECISIONS
-- 2026-12-05, Product photos), so every image_path written by the seed moves
-- from <shop>/<product>.webp to <shop>/<product>.avif, the paths the photos
-- were uploaded to. The seed now writes .avif itself; this updates the rows
-- that already exist (the seed skips them). Only a trailing ".webp" changes,
-- and running it again changes nothing.
update public.products
set image_path = regexp_replace(image_path, '\.webp$', '.avif')
where image_path like '%.webp';

-- The landing page's shop rows: the first 50 shops by name, slug breaking a
-- tie between two shops of the same name, so the rows are the same on
-- every render:
--   select ... from shops order by name, slug limit 50
-- With this index the database reads the first 50 entries in order instead
-- of sorting every shop. (The full shop list, for the sitemap, is read by
-- slug, which its unique index already serves.)
create index shops_name_slug_idx on public.shops (name, slug);

-- Checks for migration 20261224220000_products_shop_id_id_idx. Run on the
-- hosted database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed.

-- 1. The index the product batches read by is there, on (shop_id, id).
do $$
begin
  assert exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'products'
      and indexname = 'products_shop_id_id_idx'
      and indexdef like '%(shop_id, id)'),
    'the products (shop_id, id) index is missing or different';
end $$;

-- 2. With it, a batch read starts at the cursor instead of scanning: the
-- plan for "this shop's products after an id, by id, a few at a time" uses
-- it (sequential scans off, so the answer doesn't depend on table size).
do $$
declare
  plan text := '';
  line text;
begin
  perform set_config('enable_seqscan', 'off', true);
  for line in execute
    'explain select id from public.products
     where shop_id = ''00000000-0000-4000-8000-000000904001''
       and id > ''00000000-0000-4000-8000-000000904002''
     order by id limit 50'
  loop
    plan := plan || line || ' ';
  end loop;
  assert plan like '%products_shop_id_id_idx%',
    'a product batch read does not use products_shop_id_id_idx: ' || plan;
  perform set_config('enable_seqscan', 'on', true);
end $$;

select 'products_shop_id_id_idx: all 2 checks passed';

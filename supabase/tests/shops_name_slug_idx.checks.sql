-- Checks for migration 20261224221000_shops_name_slug_idx. Run on the
-- hosted database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed.

-- 1. The index the landing page's shop rows read by is there.
do $$
begin
  assert exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'shops'
      and indexname = 'shops_name_slug_idx'
      and indexdef like '%(name, slug)'),
    'the shops (name, slug) index is missing or different';
end $$;

-- 2. The showcase's order is read from it, not sorted (sequential scans
-- off, so the answer doesn't depend on how few shops there are).
do $$
declare
  plan text := '';
  line text;
begin
  perform set_config('enable_seqscan', 'off', true);
  for line in execute
    'explain select slug from public.shops order by name, slug limit 50'
  loop
    plan := plan || line || ' ';
  end loop;
  assert plan like '%shops_name_slug_idx%' and plan not like '%Sort%',
    'the showcase''s shop order does not come from shops_name_slug_idx: '
      || plan;
  perform set_config('enable_seqscan', 'on', true);
end $$;

select 'shops_name_slug_idx: all 2 checks passed';

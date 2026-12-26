-- Checks for migration 20261226100000_deliveries_placed_idx. Run on the
-- hosted database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed.

-- 1. The partial index on deliveries still 'placed' is there.
do $$
begin
  assert exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'deliveries'
      and indexname = 'deliveries_placed_idx'
      and indexdef like '%(shop_id, updated_at, order_id) WHERE (status = ''placed''::%'),
    'the placed deliveries index is missing or different';
end $$;

-- 2. The board's read of paid orders still "New" starts from it.
do $$
declare
  plan text := '';
  line text;
begin
  perform set_config('enable_seqscan', 'off', true);
  for line in execute
    'explain select d.order_id from public.deliveries d
     join public.orders o on o.id = d.order_id and o.shop_id = d.shop_id
     where d.shop_id = ''00000000-0000-4000-8000-000000904001''
       and d.status = ''placed'' and o.paid_at is not null
     order by d.updated_at, d.order_id limit 16'
  loop
    plan := plan || line || ' ';
  end loop;
  assert plan like '%deliveries_placed_idx%',
    'the waiting orders read does not use deliveries_placed_idx: ' || plan;
  perform set_config('enable_seqscan', 'on', true);
end $$;

select 'deliveries_placed_idx: all 2 checks passed';

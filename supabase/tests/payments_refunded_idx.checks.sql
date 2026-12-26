-- Checks for migration 20261224222000_payments_refunded_idx. Run on the
-- hosted database inside a transaction that is always rolled back (see
-- create_orders.checks.sql). Each check raises an error when it fails, so
-- reaching the last line means every check passed.

-- 1. The partial index on refunded payments is there.
do $$
begin
  assert exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'payments'
      and indexname = 'payments_refunded_order_id_idx'
      and indexdef like '%(order_id) WHERE (refund_reason IS NOT NULL)'),
    'the refunded payments index is missing or different';
end $$;

-- 2. The board's refunded count starts from it.
do $$
declare
  plan text := '';
  line text;
begin
  perform set_config('enable_seqscan', 'off', true);
  for line in execute
    'explain select count(*) from public.payments p
     where p.refund_reason is not null
       and exists (select 1 from public.orders o
                   where o.id = p.order_id
                     and o.shop_id = ''00000000-0000-4000-8000-000000904001''
                     and o.paid_at is not null)'
  loop
    plan := plan || line || ' ';
  end loop;
  assert plan like '%payments_refunded_order_id_idx%',
    'the refunded count does not use payments_refunded_order_id_idx: ' || plan;
  perform set_config('enable_seqscan', 'on', true);
end $$;

select 'payments_refunded_idx: all 2 checks passed';

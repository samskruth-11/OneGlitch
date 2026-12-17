-- Checks for migration 20261211143000_drop_old_create_order.
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.

-- 1. Only one create_order is left: the one that takes an email.
do $$
begin
  assert to_regprocedure(
    'public.create_order(uuid, text, text, text, text, jsonb)') is null,
    'the create_order without an email is still there';
  assert to_regprocedure(
    'public.create_order(uuid, text, text, text, text, text, jsonb)')
    is not null, 'the create_order with an email is gone';
  assert (select count(*) from pg_proc
          where proname = 'create_order'
            and pronamespace = 'public'::regnamespace) = 1,
    'more than one create_order';
end $$;

select 'all 1 checks passed' as result;

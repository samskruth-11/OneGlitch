-- Checks for migration 20261215110000_create_order_replay_rules.
-- Run on the hosted database inside a transaction that is
-- always rolled back (npm run db:trial). Its own shop and products, so no
-- other checks file's rows are touched. Each check raises an error when it
-- fails, so reaching the last line means every check passed.
-- Since migration 20261225100000_drop_create_order only the products rule
-- is checked here: the replay rules belonged to create_order, which is
-- gone (place_order's own checks cover resuming a checkout).

insert into public.shops (id, slug, name, city)
values ('00000000-0000-0000-0000-0000000a2001', 'audit-replay-shop',
        'Replay Test Shop', 'Hubballi');

-- 1. No product under Rs 1 (Razorpay's smallest order); Rs 1 itself is fine.
do $$
begin
  begin
    insert into public.products (shop_id, slug, name, price_paise)
    values ('00000000-0000-0000-0000-0000000a2001', 'replay-sweet',
            '{"en": "Replay sweet"}', 99);
    raise exception 'FAIL: a 99-paise product was accepted';
  exception when check_violation then null;
  end;
  insert into public.products (shop_id, slug, name, price_paise)
  values ('00000000-0000-0000-0000-0000000a2001', 'replay-sweet',
          '{"en": "Replay sweet"}', 100);
end $$;

select 'all 1 checks passed' as result;

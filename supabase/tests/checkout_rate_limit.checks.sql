-- Checks for migration 20261209085315_checkout_rate_limit (Step 27c).
-- Run on the hosted database inside a transaction that is always rolled
-- back (see create_orders.checks.sql). Each check raises an error when it
-- fails, so reaching the last line means every check passed.
-- now() is fixed for the whole transaction, so every attempt here falls in
-- the same 10-minute window.

-- 1. Only service_role may call it; the API roles can't see the private schema.
do $$
declare f regprocedure := 'public.allow_checkout(text, text)'::regprocedure;
begin
  assert not has_function_privilege('anon', f, 'execute'), 'anon can call it';
  assert not has_function_privilege('authenticated', f, 'execute'),
    'authenticated can call it';
  assert has_function_privilege('service_role', f, 'execute'),
    'service_role cannot call it';
  assert not has_schema_privilege('anon', 'private', 'usage'),
    'anon can use the private schema';
  assert not has_schema_privilege('authenticated', 'private', 'usage'),
    'authenticated can use the private schema';
end $$;

-- 2. An attempt older than an hour, to be swept by the next call.
insert into private.checkout_attempts (phone_hash, attempted_at)
values ('\x00'::bytea, now() - interval '2 hours');

set local role service_role;

-- 3–6. The limits (as changed by
-- 20261215120000_checkout_limit_per_address).
do $$
begin
  -- 3. A phone gets 10 attempts from one address in 10 minutes; the 11th
  -- from that address is refused.
  for i in 1..10 loop
    assert public.allow_checkout('9876543210', '203.0.113.7'),
      format('attempt %s refused', i);
  end loop;
  assert not public.allow_checkout('9876543210', '203.0.113.7'),
    '11th attempt for one phone from one address allowed';
  -- ...but the same phone from another address still gets through: a
  -- stranger's tries don't lock the shopper out.
  assert public.allow_checkout('9876543210', '198.51.100.9'),
    'the shopper was locked out by tries from another address';
  -- Another phone from another IP is unaffected.
  assert public.allow_checkout('9123456780', '198.51.100.1'),
    'another phone was refused';

  -- 4. An IP gets 30 attempts in 10 minutes (10 used above); the 31st is
  -- refused, whatever the phone.
  for i in 1..20 loop
    assert public.allow_checkout('70000000' || lpad(i::text, 2, '0'),
                                 '203.0.113.7'),
      format('IP attempt %s refused', i + 10);
  end loop;
  assert not public.allow_checkout('8000000001', '203.0.113.7'),
    '31st attempt from one IP allowed';

  -- 5. No IP known: the pair is (phone, no address), 10 attempts.
  for i in 1..10 loop
    assert public.allow_checkout('9000000001', null),
      format('attempt %s with no IP refused', i);
  end loop;
  assert not public.allow_checkout('9000000001', null),
    '11th attempt with no IP allowed';

  -- 5b. The ceiling: 50 attempts for one phone from all addresses together
  -- (5 addresses x 10); the 51st, from a new address, is refused.
  for address in 1..5 loop
    for i in 1..10 loop
      assert public.allow_checkout('9555500001', '192.0.2.' || address),
        format('attempt %s from address %s refused', i, address);
    end loop;
  end loop;
  assert not public.allow_checkout('9555500001', '192.0.2.99'),
    '51st attempt for one phone allowed';
end $$;

reset role;

-- 6. Refused attempts aren't recorded; nothing is stored as typed; the old
-- attempt was swept.
do $$
begin
  assert (select count(*) from private.checkout_attempts
          where ip_hash is not distinct from extensions.hmac('203.0.113.7',
            (select decrypted_secret from vault.decrypted_secrets
             where name = 'checkout_attempts_key'), 'sha256')) = 30,
    'refused attempts were recorded';
  assert not exists (
    select 1 from private.checkout_attempts
    where phone_hash = convert_to('9876543210', 'UTF8')
       or ip_hash = convert_to('203.0.113.7', 'UTF8')),
    'a phone or IP was stored as typed';
  assert (select bool_and(octet_length(phone_hash) = 32)
          from private.checkout_attempts), 'a phone hash is not an HMAC';
  assert not exists (
    select 1 from private.checkout_attempts where phone_hash = '\x00'::bytea),
    'the 2-hour-old attempt was not swept';
end $$;

select 'all 6 checks passed' as result;

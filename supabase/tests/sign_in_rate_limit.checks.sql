-- Checks for public.allow_sign_in: migration 20261212130000_sign_in_rate_limit
-- (Step 31f) as changed by 20261215100000_sign_in_limit_per_address.
-- Run on the hosted database inside a transaction that is always
-- rolled back (npm run db:trial). now() is fixed for the whole transaction,
-- so every try here falls in the same 15-minute window.

-- 1. Only service_role may call it.
do $$
declare f regprocedure := 'public.allow_sign_in(text, text)'::regprocedure;
begin
  assert not has_function_privilege('anon', f, 'execute'), 'anon can call it';
  assert not has_function_privilege('authenticated', f, 'execute'),
    'authenticated can call it';
  assert has_function_privilege('service_role', f, 'execute'),
    'service_role cannot call it';
end $$;

-- An attempt older than an hour, to be swept by the next call.
insert into private.sign_in_attempts (email_hash, attempted_at)
values ('\x00'::bytea, now() - interval '2 hours');

set local role service_role;

do $$
begin
  -- 2. An email gets 10 tries from one address in 15 minutes, whatever its
  --    case or spaces; the 11th from that address is refused.
  for i in 1..10 loop
    assert public.allow_sign_in(
      case when i % 2 = 0 then 'Owner@Example.com ' else 'owner@example.com' end,
      '203.0.113.9'), format('try %s refused', i);
  end loop;
  assert not public.allow_sign_in('OWNER@example.com', '203.0.113.9'),
    '11th try for one email from one address allowed';
  --    ...but the same email from another address still gets in: a
  --    stranger's wrong guesses don't lock the owner out.
  assert public.allow_sign_in('owner@example.com', '198.51.100.9'),
    'the owner was locked out by tries from another address';
  -- Another email from another IP is unaffected.
  assert public.allow_sign_in('someone@example.com', '198.51.100.2'),
    'another email was refused';

  -- 3. An IP gets 30 tries in 15 minutes (10 used above); the 31st is
  --    refused, whatever the email.
  for i in 1..20 loop
    assert public.allow_sign_in('guess' || i || '@example.com', '203.0.113.9'),
      format('IP try %s refused', i + 10);
  end loop;
  assert not public.allow_sign_in('new@example.com', '203.0.113.9'),
    '31st try from one IP allowed';

  -- 4. No IP known: the pair is (email, no address), 10 tries.
  for i in 1..10 loop
    assert public.allow_sign_in('noip@example.com', null),
      format('try %s with no IP refused', i);
  end loop;
  assert not public.allow_sign_in('noip@example.com', null),
    '11th try with no IP allowed';
  assert public.allow_sign_in('noip@example.com', '198.51.100.3'),
    'tries with no IP locked out a known address';

  -- 5. The ceiling: 100 tries for one email from all addresses together
  --    (10 addresses x 10 tries); the 101st, from a new address, is refused.
  for address in 1..10 loop
    for i in 1..10 loop
      assert public.allow_sign_in('busy@example.com', '192.0.2.' || address),
        format('try %s from address %s refused', i, address);
    end loop;
  end loop;
  assert not public.allow_sign_in('busy@example.com', '192.0.2.99'),
    '101st try for one email allowed';
end $$;

reset role;

-- 6. Refused tries aren't recorded, nothing is stored as typed, the old
--    try was swept.
do $$
begin
  -- Only this trial's rows (now() is fixed in a transaction): real sign-ins
  -- from the last hour stay in the live table.
  assert (select count(*) from private.sign_in_attempts
          where attempted_at = now()) = 143,
    format('%s tries recorded, expected 143 (10 + 1 + 1 + 20 + 10 + 1 + 100)',
      (select count(*) from private.sign_in_attempts
       where attempted_at = now()));
  assert not exists (select 1 from private.sign_in_attempts
                     where email_hash = '\x00'::bytea), 'old try not swept';
  assert not exists (
    select 1 from private.sign_in_attempts
    where position(convert_to('example.com', 'utf8') in email_hash) > 0),
    'an email stored as typed';
end $$;

select 'sign_in_rate_limit: all 6 checks passed' as result;

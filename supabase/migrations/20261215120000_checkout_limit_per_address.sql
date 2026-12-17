-- 15 Dec 2026, checkout half: the checkout limit could be used
-- to lock a shopper out. The sign-in half is
-- 20261215100000_sign_in_limit_per_address.sql; the reasoning is the same.
--
-- Before: 5 tries per phone in 10 minutes, whatever address they came from.
-- A checkout needs no payment to count (a made-up product is enough), so
-- anyone who knew a shopper's mobile number could use up its 5 tries every
-- 10 minutes from one laptop, and the shopper's own order was refused.
--
-- Now the tight limit is per phone AND address together:
--   - 10 tries per (phone, IP) in 10 minutes. 10, not 5: since the fixes of
--     15 Dec one tap on Pay can be two tries (when the saved order can't be
--     reused, the page sends once more with a new key), and "the total
--     changed, tap again" is another.
--   - 30 tries per IP, as before (many phones share an IP on mobile
--     networks).
--   - 50 tries per phone from all addresses together: a ceiling.
-- With no IP known (next dev) the pair is (phone, no address): 10 tries.
--
-- What this costs: one phone number can now have up to 50 unpaid orders
-- started in 10 minutes by someone with 5 or more addresses (before: 5).
-- Each is a row no shop sees (the board shows paid orders only) and one
-- Razorpay order. Someone with that many addresses can still reach the
-- ceiling and lock the number out. DECISIONS 2026-12-15.
--
-- Everything else is unchanged from 20261209085315_checkout_rate_limit.sql.
-- Same name and arguments, so the grants stay: service_role only.

create or replace function public.allow_checkout(customer_phone text, client_ip text)
returns boolean
language plpgsql
-- Runs as its owner, to read Vault and the private table, which no API role
-- can reach. search_path is empty so every name is schema-qualified.
security definer
set search_path = ''
as $$
declare
  key text;
  phone_mac bytea;
  ip_mac bytea;
  since timestamptz := now() - interval '10 minutes';
  from_this_address integer;
  from_anywhere integer;
begin
  select decrypted_secret into key
  from vault.decrypted_secrets where name = 'checkout_attempts_key';
  if key is null then
    raise exception 'rate_limit_key_missing';
  end if;

  delete from private.checkout_attempts
  where attempted_at < now() - interval '1 hour';

  phone_mac := extensions.hmac(customer_phone, key, 'sha256');
  ip_mac := case when client_ip is null then null
                 else extensions.hmac(client_ip, key, 'sha256') end;

  perform pg_advisory_xact_lock(hashtextextended(encode(phone_mac, 'hex'), 0));

  -- One read of this phone's recent tries (checkout_attempts_phone_hash_idx):
  -- how many came from this address, and how many in all.
  -- "is not distinct from": equal, and null counts as equal to null.
  select count(*) filter (where ip_hash is not distinct from ip_mac),
         count(*)
    into from_this_address, from_anywhere
  from private.checkout_attempts
  where phone_hash = phone_mac and attempted_at >= since;

  if from_this_address >= 10
     or from_anywhere >= 50
     or (ip_mac is not null
         and (select count(*) from private.checkout_attempts
              where ip_hash = ip_mac and attempted_at >= since) >= 30) then
    return false;
  end if;

  insert into private.checkout_attempts (phone_hash, ip_hash)
  values (phone_mac, ip_mac);
  return true;
end;
$$;

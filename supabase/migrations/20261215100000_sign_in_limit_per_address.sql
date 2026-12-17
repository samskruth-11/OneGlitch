-- 15 Dec 2026, sign-in half: the sign-in limit could be used to
-- lock an owner out.
--
-- Before: 10 tries per email in 15 minutes, whatever address they came
-- from. So anyone who knew an owner's email could type 10 wrong passwords
-- every 15 minutes from one laptop, and the owner's own, correct sign-in was
-- refused for as long as that went on.
--
-- Now the tight limit is per email AND address together:
--   - 10 tries per (email, IP) in 15 minutes: a stranger's wrong guesses use
--     up the stranger's own allowance, not the owner's.
--   - 30 tries per IP, as before (many phones share an IP on mobile networks).
--   - 100 tries per email from all addresses together: a ceiling, so guesses
--     spread over many addresses still aren't unlimited.
-- With no IP known (next dev) the pair is (email, no address): 10 tries.
--
-- What this costs: one email can now be guessed up to 100 times in 15
-- minutes by someone with 10 or more addresses (before: 10). What it still
-- can't stop: someone with that many addresses can reach the ceiling and
-- lock the owner out (before: one address was enough). The real fix for
-- both is a challenge (CAPTCHA) after a few failures: DECISIONS 2026-12-15.
--
-- Everything else is unchanged from 20261212130000_sign_in_rate_limit.sql
-- (HMACs from a Vault key, the hourly sweep, the advisory lock, a refused
-- try isn't recorded). Same name and arguments, so the grants stay:
-- service_role only.

create or replace function public.allow_sign_in(email text, client_ip text)
returns boolean
language plpgsql
-- Runs as its owner, to read Vault and the private table, which no API role
-- can reach. search_path is empty so every name is schema-qualified.
security definer
set search_path = ''
as $$
declare
  key text;
  email_mac bytea;
  ip_mac bytea;
  since timestamptz := now() - interval '15 minutes';
  from_this_address integer;
  from_anywhere integer;
begin
  select decrypted_secret into key
  from vault.decrypted_secrets where name = 'sign_in_attempts_key';
  if key is null then
    raise exception 'rate_limit_key_missing';
  end if;

  delete from private.sign_in_attempts
  where attempted_at < now() - interval '1 hour';

  email_mac := extensions.hmac(lower(trim(email)), key, 'sha256');
  ip_mac := case when client_ip is null then null
                 else extensions.hmac(client_ip, key, 'sha256') end;

  perform pg_advisory_xact_lock(hashtextextended(encode(email_mac, 'hex'), 0));

  -- One read of this email's recent tries (sign_in_attempts_email_hash_idx):
  -- how many came from this address, and how many in all.
  -- "is not distinct from": equal, and null counts as equal to null.
  select count(*) filter (where ip_hash is not distinct from ip_mac),
         count(*)
    into from_this_address, from_anywhere
  from private.sign_in_attempts
  where email_hash = email_mac and attempted_at >= since;

  if from_this_address >= 10
     or from_anywhere >= 100
     or (ip_mac is not null
         and (select count(*) from private.sign_in_attempts
              where ip_hash = ip_mac and attempted_at >= since) >= 30) then
    return false;
  end if;

  insert into private.sign_in_attempts (email_hash, ip_hash)
  values (email_mac, ip_mac);
  return true;
end;
$$;

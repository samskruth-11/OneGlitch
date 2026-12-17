-- Step 31f: a rate limit on owner sign-in, our own.
--
-- Why Supabase Auth's limit isn't enough here: the sign-in runs in a Server
-- Action, so Supabase sees our server's IP for every owner, and its per-IP
-- limit becomes one bucket shared by everyone. A script could spend it on
-- guesses, and then every real owner would get "too many tries" (the review
-- of the sign-in code, 12 Dec 2026).
--
-- So the action calls public.allow_sign_in(email, ip) first, with the
-- visitor's real IP (Vercel's x-forwarded-for, src/features/checkout/
-- client-ip.ts), through the server-only admin client. Same design as
-- allow_checkout (Step 27c):
--   1. Reads its HMAC key from Vault (made at random below).
--   2. Deletes attempts older than an hour.
--   3. Turns the email (lower-cased) and the IP into HMACs: neither is
--      stored as typed.
--   4. Refuses when, in the last 15 minutes, that email has had 10 tries or
--      that IP 30 (many phones share an IP on Indian mobile networks).
--   5. Otherwise records the try and returns true.
-- A refused try isn't recorded, so the limit lifts 15 minutes after the
-- earlier tries. An advisory lock on the email's hash stops two tries at the
-- same moment both seeing 9. No IP (next dev) → only the email limit.
-- What it can't stop: guesses spread over many IPs and emails (a CAPTCHA
-- would be the next step; DECISIONS 2026-12-12).

create table private.sign_in_attempts (
  id bigint generated always as identity primary key,
  email_hash bytea not null,
  ip_hash bytea,
  attempted_at timestamptz not null default now()
);

create index sign_in_attempts_email_hash_idx
  on private.sign_in_attempts (email_hash, attempted_at);
create index sign_in_attempts_ip_hash_idx
  on private.sign_in_attempts (ip_hash, attempted_at);
create index sign_in_attempts_attempted_at_idx
  on private.sign_in_attempts (attempted_at);

do $$
begin
  if not exists (
    select 1 from vault.secrets where name = 'sign_in_attempts_key'
  ) then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'sign_in_attempts_key',
      'HMAC key for private.sign_in_attempts (Step 31f)'
    );
  end if;
end $$;

create function public.allow_sign_in(email text, client_ip text)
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

  if (select count(*) from private.sign_in_attempts
      where email_hash = email_mac and attempted_at >= since) >= 10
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

revoke all on function public.allow_sign_in(text, text)
  from public, anon, authenticated;
grant execute on function public.allow_sign_in(text, text) to service_role;

-- Step 27c: a rate limit on checkout (a public form that writes).
--
-- The server action calls public.allow_checkout(phone, ip) BEFORE
-- create_order, as its own call. That matters: it commits on its own, so an
-- attempt still counts when the order is then refused (bad lines, sold out).
-- Inside create_order, a refused order would roll its own count back, and a
-- flood of bad orders would never be limited.
--
-- What it does, in order:
--   1. Reads the HMAC key from Vault (made at random below; never in a file).
--   2. Deletes attempts older than an hour (housekeeping, every call).
--   3. Turns the phone and the IP into HMACs: neither is stored as typed.
--   4. Refuses (returns false) when, in the last 10 minutes, that phone has
--      made 5 attempts or that IP 30. The IP limit is generous because many
--      phones share one IP on Indian mobile networks.
--   5. Otherwise records the attempt and returns true.
-- A refused attempt isn't recorded, so the limit lifts 10 minutes after the
-- earlier attempts, however often someone keeps trying.
--
-- What can go wrong: two calls at the same moment for one phone could both
-- see 4 and pass; an advisory lock on the phone's hash serialises them. The
-- IP count has no lock (a soft limit). No IP (null) means only the phone
-- limit applies.

create table private.checkout_attempts (
  id bigint generated always as identity primary key,
  phone_hash bytea not null,
  ip_hash bytea,
  attempted_at timestamptz not null default now()
);

create index checkout_attempts_phone_hash_idx
  on private.checkout_attempts (phone_hash, attempted_at);
create index checkout_attempts_ip_hash_idx
  on private.checkout_attempts (ip_hash, attempted_at);
create index checkout_attempts_attempted_at_idx
  on private.checkout_attempts (attempted_at);

-- The HMAC key: 32 random bytes made by the database itself, kept in Vault.
-- Only created when missing, so re-running on a branch keeps working.
do $$
begin
  if not exists (
    select 1 from vault.secrets where name = 'checkout_attempts_key'
  ) then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'checkout_attempts_key',
      'HMAC key for private.checkout_attempts (Step 27c)'
    );
  end if;
end $$;

create function public.allow_checkout(customer_phone text, client_ip text)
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

  if (select count(*) from private.checkout_attempts
      where phone_hash = phone_mac and attempted_at >= since) >= 5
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

revoke all on function public.allow_checkout(text, text)
  from public, anon, authenticated;
grant execute on function public.allow_checkout(text, text) to service_role;

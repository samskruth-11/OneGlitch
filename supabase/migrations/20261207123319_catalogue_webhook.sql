-- Step 22: tell the app when a shop's catalogue changes, so it can expire
-- that shop's cached catalogue at once (DECISIONS 2026-12-07, "Refreshing a
-- shop's cached catalogue").
--
-- What happens, in order:
--   1. A statement inserts, updates or deletes rows in products or
--      categories (the admin, the SQL editor, a script: any source).
--   2. One AFTER ... FOR EACH STATEMENT trigger runs, however many rows
--      changed, and collects the shops those rows belong to (from the
--      statement's transition tables, old_rows and new_rows).
--   3. It reads the webhook's URL and secret from Supabase Vault. Not set
--      (a fresh or branch database) → it does nothing.
--   4. It queues one POST per 100 shops through pg_net:
--      body {"shops": [...]} plus x-thela-timestamp and x-thela-signature
--      (hex HMAC-SHA256 of "<timestamp>.<body>"), checked by
--      src/lib/webhooks/signature.ts.
--   5. pg_net sends queued requests from a background worker only after the
--      transaction commits; a rolled-back change sends nothing.
--
-- What can go wrong: pg_net sends once and doesn't retry, so a request lost
-- to a network error or an app outage leaves the old catalogue until the
-- next change or the cache's own lifetime (cacheLife "days"). A shop deleted
-- with its products sends nothing (its slug is gone); shops aren't deleted
-- in the MVP.

create extension if not exists pg_net with schema extensions;

-- Functions the API must never call. Only the schemas listed in the Data
-- API settings (public, graphql_public) are reachable through the API, and
-- nobody but the owner gets USAGE on this one.
create schema if not exists private;
revoke all on schema private from public;

create or replace function private.notify_catalogue_change()
returns trigger
language plpgsql
-- Runs as its owner, so it can read Vault and queue a request whoever made
-- the change (from Step 33, shop owners through RLS). search_path is empty
-- so every name below is schema-qualified and can't be swapped out.
security definer
set search_path = ''
as $$
declare
  webhook_url text;
  webhook_secret text;
  shop_ids uuid[];
  chunk text[];
  payload jsonb;
  sent_at text;
begin
  select decrypted_secret into webhook_url
  from vault.decrypted_secrets where name = 'catalogue_webhook_url';
  select decrypted_secret into webhook_secret
  from vault.decrypted_secrets where name = 'catalogue_webhook_secret';
  if webhook_url is null or webhook_secret is null then
    return null;
  end if;

  -- Each trigger names only the transition tables its event has.
  if tg_op = 'INSERT' then
    select array_agg(distinct shop_id) into shop_ids from new_rows;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct shop_id) into shop_ids from old_rows;
  else
    select array_agg(distinct shop_id) into shop_ids
    from (select shop_id from new_rows union select shop_id from old_rows) as changed;
  end if;
  if shop_ids is null then
    return null; -- the statement changed no rows
  end if;

  -- At most 100 shops per request (the route's limit).
  for chunk in
    select array_agg(slug order by slug)
    from (
      select slug, (row_number() over (order by slug) - 1) / 100 as batch
      from public.shops
      where id = any (shop_ids)
    ) as numbered
    group by batch
  loop
    payload := jsonb_build_object('shops', to_jsonb(chunk));
    sent_at := floor(extract(epoch from clock_timestamp()))::bigint::text;
    -- pg_net sends the body as payload::text, so the signature is made over
    -- exactly that text.
    perform net.http_post(
      url := webhook_url,
      body := payload,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-thela-timestamp', sent_at,
        'x-thela-signature', encode(
          extensions.hmac(sent_at || '.' || payload::text, webhook_secret, 'sha256'),
          'hex'
        )
      )
    );
  end loop;

  return null;
end;
$$;

revoke all on function private.notify_catalogue_change() from public, anon, authenticated;

-- Statement-level triggers with transition tables: one call per statement,
-- not per row, so a bulk change (the seed, an import) sends one request.
-- Postgres allows transition tables on one event per trigger, hence three.
create trigger products_notify_insert
  after insert on public.products
  referencing new table as new_rows
  for each statement execute function private.notify_catalogue_change();
create trigger products_notify_update
  after update on public.products
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.notify_catalogue_change();
create trigger products_notify_delete
  after delete on public.products
  referencing old table as old_rows
  for each statement execute function private.notify_catalogue_change();

create trigger categories_notify_insert
  after insert on public.categories
  referencing new table as new_rows
  for each statement execute function private.notify_catalogue_change();
create trigger categories_notify_update
  after update on public.categories
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.notify_catalogue_change();
create trigger categories_notify_delete
  after delete on public.categories
  referencing old table as old_rows
  for each statement execute function private.notify_catalogue_change();

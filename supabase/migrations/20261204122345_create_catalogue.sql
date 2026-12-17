-- Step 8: the public catalogue. Shops, their categories and their products.
-- RLS is switched on for every table here with no policies yet, so nothing is
-- readable through Supabase's public API until Step 9 adds the read policies.

-- Keeps updated_at honest whatever code does the update. An empty search_path
-- stops a caller's search_path from changing what the function resolves.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- True when names is a JSON object with a non-empty English string, e.g.
-- {"en": "Breads", "kn": "...", "hi": "..."}. Written out so a missing "en"
-- gives false: a bare (names -> 'en') check gives NULL when the key is missing,
-- and a CHECK constraint lets NULL through.
create function public.has_english_name(names jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(names) = 'object'
      and jsonb_typeof(names -> 'en') = 'string'
      and char_length(names ->> 'en') > 0,
    false
  );
$$;

-- Shops -----------------------------------------------------------------------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  -- Used in URLs (/s/meera-bakery): lowercase words joined by single hyphens.
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  name text not null check (char_length(name) between 1 and 100),
  city text not null check (char_length(city) between 1 and 60),
  created_at timestamptz not null default now()
);

alter table public.shops enable row level security;

-- Categories ------------------------------------------------------------------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  -- One name per language. English is required: it's the fallback when a
  -- translation is missing.
  name jsonb not null
    check (public.has_english_name(name)),
  sort integer not null default 0,
  -- Leads with shop_id, so it also serves as the index for the shop_id key.
  unique (shop_id, slug),
  -- The target of products' two-column foreign key below.
  unique (id, shop_id)
);

alter table public.categories enable row level security;

-- Products --------------------------------------------------------------------

create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  -- Optional: a product can sit outside every category.
  category_id uuid,
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  name jsonb not null
    check (public.has_english_name(name)),
  description jsonb not null default '{}'::jsonb
    check (jsonb_typeof(description) = 'object'),
  -- Money in paise, never rupees with decimals: 4550 = Rs 45.50.
  price_paise integer not null check (price_paise > 0),
  -- A path inside Supabase Storage, not a full URL.
  image_path text,
  in_stock boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, slug),
  -- Both columns in one key: the category must belong to this same shop.
  -- Deleting a category empties only category_id; shop_id stays.
  foreign key (category_id, shop_id)
    references public.categories (id, shop_id)
    on delete set null (category_id)
);

alter table public.products enable row level security;

-- The storefront lists a shop's products by category. The same index serves
-- the two-column foreign key above (both its columns, equality only).
create index products_shop_id_category_id_idx
  on public.products (shop_id, category_id);

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

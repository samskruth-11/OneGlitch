-- Step 26: orders and payments.
--   orders          who bought from which shop, and the total (written once)
--   order_items     what was bought; name and price copied at order time
--   payments        each Razorpay payment attempt for an order
--   deliveries      where the order goes and how far it has got (one per order)
--   webhook_events  Razorpay events already handled (the idempotency guard)
--
-- Who can reach these tables:
--   - The public API roles (anon, authenticated): nothing. On this project a
--     new table gives them TRUNCATE, REFERENCES, TRIGGER and MAINTAIN by
--     default (checked 9 Dec 2026), and RLS doesn't cover TRUNCATE, so all of
--     it is revoked. Shop members get read policies along with shop_members
--     (Step 31).
--   - service_role (the server-only admin client): exactly what checkout and
--     the webhook do. Insert and read everywhere; update only payments (the
--     webhook marks them paid) and deliveries (status). No delete: orders
--     are records.
--   - RLS is on for every table with no policies yet, so even a grant made
--     by mistake later shows no rows to the API roles.

create type public.payment_status as enum ('created', 'paid', 'failed');

create type public.delivery_status as enum (
  'placed', 'confirmed', 'packed', 'out_for_delivery', 'delivered', 'cancelled'
);

-- Orders ----------------------------------------------------------------------

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  -- restrict, not cascade: deleting a shop must not silently delete its orders.
  shop_id uuid not null references public.shops (id) on delete restrict,
  customer_name text not null
    check (char_length(customer_name) between 1 and 100),
  -- An Indian mobile number: 10 digits starting 6-9, stored without +91.
  customer_phone text not null check (customer_phone ~ '^[6-9][0-9]{9}$'),
  total_paise integer not null check (total_paise > 0),
  -- The customer's key to their order page: 128 random bits, so the link
  -- can't be guessed from an order id or another customer's link.
  view_token text not null unique
    default encode(extensions.gen_random_bytes(16), 'hex')
    check (view_token ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now(),
  -- The target of deliveries' two-column foreign key below.
  unique (id, shop_id)
);

alter table public.orders enable row level security;

-- The admin list: one shop's orders, newest first, paged by keyset on
-- (created_at, id). Leads with shop_id, so it also indexes the foreign key.
create index orders_shop_id_created_at_id_idx
  on public.orders (shop_id, created_at desc, id desc);

-- Order items -----------------------------------------------------------------

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  -- set null: deleting a product later keeps the record of what was bought
  -- (the name and price below).
  product_id uuid references public.products (id) on delete set null,
  product_name jsonb not null check (public.has_english_name(product_name)),
  -- The same limit as the cart (MAX_QUANTITY in src/features/cart/quantity.ts).
  qty integer not null check (qty between 1 and 20),
  unit_price_paise integer not null check (unit_price_paise > 0),
  -- One line per product. Leads with order_id, so it indexes that key too.
  unique (order_id, product_id)
);

alter table public.order_items enable row level security;

create index order_items_product_id_idx on public.order_items (product_id);

-- Payments --------------------------------------------------------------------

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  razorpay_order_id text not null unique
    check (razorpay_order_id ~ '^order_[A-Za-z0-9]+$'),
  -- Unique: the webhook's second guard against handling one payment twice.
  razorpay_payment_id text unique
    check (razorpay_payment_id ~ '^pay_[A-Za-z0-9]+$'),
  status public.payment_status not null default 'created',
  amount_paise integer not null check (amount_paise > 0),
  created_at timestamptz not null default now(),
  -- A paid row always names the Razorpay payment that paid it.
  check (status <> 'paid' or razorpay_payment_id is not null)
);

alter table public.payments enable row level security;

create index payments_order_id_idx on public.payments (order_id);

-- Deliveries ------------------------------------------------------------------

create table public.deliveries (
  order_id uuid primary key,
  -- Repeated from the order so RLS, the status filter and Realtime's per-shop
  -- filter need no join; the two-column key keeps it equal to the order's.
  shop_id uuid not null,
  address text not null check (char_length(address) between 10 and 500),
  status public.delivery_status not null default 'placed',
  updated_at timestamptz not null default now(),
  foreign key (order_id, shop_id)
    references public.orders (id, shop_id) on delete cascade
);

alter table public.deliveries enable row level security;

-- The admin list filtered by status ("everything still to pack").
create index deliveries_shop_id_status_idx
  on public.deliveries (shop_id, status);

create trigger deliveries_set_updated_at
  before update on public.deliveries
  for each row execute function public.set_updated_at();

-- Webhook events --------------------------------------------------------------

-- The primary key is the guard: the webhook handles an event only if its
-- insert here succeeds, so a retried delivery of the same event is skipped.
create table public.webhook_events (
  event_id text primary key check (char_length(event_id) between 1 and 100),
  type text not null check (char_length(type) between 1 and 100),
  received_at timestamptz not null default now()
);

alter table public.webhook_events enable row level security;

-- Grants ----------------------------------------------------------------------

revoke all on
  public.orders, public.order_items, public.payments,
  public.deliveries, public.webhook_events
  from anon, authenticated, service_role;

grant select, insert
  on public.orders, public.order_items, public.webhook_events
  to service_role;

grant select, insert, update
  on public.payments, public.deliveries
  to service_role;

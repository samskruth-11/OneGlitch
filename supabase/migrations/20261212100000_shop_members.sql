-- Step 31a: who may run which shop.
--
-- shop_members links a signed-in user (auth.users) to a shop, with a role.
-- A table rather than a list on the shop (SPEC §6): each membership is its
-- own row, carries a role, and has an index for the RLS checks that use it.
--
-- How the admin uses it (Steps 31–33):
--   1. The owner signs in; their requests to Supabase carry a JWT whose
--      `sub` is their user id, which auth.uid() reads.
--   2. The admin pages read "my shops" from this table; the policy below
--      shows each user only their own rows.
--   3. Later migrations give members rights on their shops' orders and
--      products with a policy of the form
--        shop_id in (select shop_id from public.shop_members
--                    where user_id = (select auth.uid()))
--      which works because of 2: the sub-select sees only the user's rows.
--
-- Who adds members: nobody through the API (no insert/update/delete grant).
-- For now a row is added with SQL by the project's owner; inviting staff is
-- out of scope.

create type public.shop_role as enum ('owner', 'staff');

create table public.shop_members (
  -- cascade: a membership means nothing once its shop or user is gone.
  shop_id uuid not null references public.shops (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.shop_role not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);

alter table public.shop_members enable row level security;

-- "Which shops is this user in?": every RLS check above asks this. The
-- primary key leads with shop_id, so it can't answer it; this index can
-- (and it indexes the user_id foreign key).
create index shop_members_user_id_shop_id_idx
  on public.shop_members (user_id, shop_id);

-- Grants: a new table gives the API roles TRUNCATE, REFERENCES, TRIGGER and
-- MAINTAIN by default on this project (see create_orders), so start from
-- nothing and give signed-in users read only.
revoke all on public.shop_members from anon, authenticated, service_role;
grant select on public.shop_members to authenticated;

-- (select auth.uid()) rather than auth.uid(): Postgres then works the value
-- out once per query instead of once per row (Supabase's RLS performance
-- advice).
create policy "Members read their own memberships"
  on public.shop_members
  for select
  to authenticated
  using (user_id = (select auth.uid()));

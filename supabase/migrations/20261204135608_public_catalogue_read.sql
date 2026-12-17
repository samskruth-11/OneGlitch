-- Step 9: anyone may read the catalogue (shops, categories, products).
-- Two locks must both open for a read through Supabase's API:
--   1. a grant: may this role use the table at all?
--   2. an RLS policy: which rows may it see?
-- Only select is granted. Writing stays closed to the API roles until owners
-- get their own policies (Step 25), so a mistake in a read policy can never
-- let a shopper change data.

grant select on public.shops, public.categories, public.products
  to anon, authenticated;

-- anon = shoppers who aren't signed in; authenticated = signed-in shop staff,
-- who also browse storefronts. using (true) = every row.

create policy "Anyone can read shops"
  on public.shops for select
  to anon, authenticated
  using (true);

create policy "Anyone can read categories"
  on public.categories for select
  to anon, authenticated
  using (true);

-- Out-of-stock products are included on purpose: the storefront shows them
-- with an "Out of stock" label instead of hiding them.
create policy "Anyone can read products"
  on public.products for select
  to anon, authenticated
  using (true);

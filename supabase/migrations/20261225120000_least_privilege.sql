-- Takes back permissions the public roles never needed. They came from the
-- platform's defaults when the first tables were made; `products` lost its
-- own in 20261212120000_member_products.
--
-- TRUNCATE is the one that matters: it empties a table and Row Level
-- Security doesn't apply to it. The web API can't send it, so nothing could
-- use it, but a permission nobody needs is one mistake away from mattering.
-- Reading the catalogue (SELECT) stays as it is.
revoke truncate, references, trigger on public.shops, public.categories
  from anon, authenticated;

-- A trigger function: the database runs it, nobody calls it. (Firing a
-- trigger doesn't need this permission.)
revoke all on function public.set_updated_at() from public, anon, authenticated;

-- The last of the platform's default permissions on the first two tables
-- (20261225120000_least_privilege took back the others). MAINTAIN allows
-- upkeep commands such as VACUUM, REINDEX and LOCK TABLE, which browsers
-- have no use for.
revoke maintain on public.shops, public.categories from anon, authenticated;

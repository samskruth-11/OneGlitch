import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env/public";
import type { Database } from "./database.types";

/**
 * Read-only client for the public catalogue (shops, categories, products).
 *
 * It sends no cookies and keeps no session, so every request runs as the
 * `anon` role and returns the same data for every visitor. That is what makes
 * its results cacheable: code inside `"use cache"` may not read cookies, so
 * the cookie-based session client can't be used there. What anon may read is
 * decided by RLS in the database (migration 20261204135608).
 *
 * `no-store`: the only cache for these reads is the "use cache" function
 * around them, which the catalogue webhook can expire. Left to its default,
 * `next build` also keeps each response in .next/cache/fetch-cache, a folder
 * the next build starts from, so a deploy could publish products as they
 * were up to a day earlier (BUGS.md, 25 Dec 2026).
 */
export function createPublicClient() {
  return createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    },
  );
}

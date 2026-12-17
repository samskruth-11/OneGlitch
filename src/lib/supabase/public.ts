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
    },
  );
}

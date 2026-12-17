import { createBrowserClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env/public";
import type { Database } from "./database.types";

/**
 * Client for Client Components: live updates over Realtime (order status, the
 * admin order board) and sign-in. It reads the same session cookies the
 * server client writes. createBrowserClient returns one shared instance per
 * browser tab, so calling this in several components is cheap.
 */
export function createClient() {
  return createBrowserClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

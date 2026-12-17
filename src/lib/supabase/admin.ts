import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env/public";
import { serverEnv } from "@/lib/env/server";
import type { Database } from "./database.types";

/**
 * Client with the secret key: it bypasses Row Level Security completely.
 *
 * Only for trusted server work that no user role is allowed to do directly,
 * such as creating an order with prices read from the database, or recording a
 * payment from Razorpay's verified webhook. Never build a query for it from
 * unchecked user input: validate with Zod first.
 */
export function createAdminClient() {
  return createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    serverEnv().SUPABASE_SECRET_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}

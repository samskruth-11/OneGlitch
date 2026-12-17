import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env/public";
import type { Database } from "./database.types";

/**
 * Client for server code that acts as the signed-in user (the admin pages).
 *
 * How the session travels:
 * 1. After sign-in, Supabase's tokens live in cookies on the browser.
 * 2. Each request brings those cookies; getAll() hands them to this client,
 *    so queries run as that user and RLS applies to them.
 * 3. When the access token expires, the client refreshes it and calls
 *    setAll() to write the new tokens back as cookies.
 * 4. Server Components can't write cookies (the response has already
 *    started), so setAll() fails there. The proxy (route protection, Step 31)
 *    refreshes the session before rendering, so that failure is safe to ignore.
 *
 * Create one per request; never share a client between requests.
 * Not for cached pages: reading cookies makes a page dynamic.
 */
export async function createSessionClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component: see step 4 above.
          }
        },
      },
    },
  );
}

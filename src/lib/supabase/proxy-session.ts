// The sign-in session, as the proxy sees it (admin pages only).
//
// How a request goes, in order:
//   1. The browser sends Supabase's auth cookies.
//   2. getClaims() checks the access token's signature (it does not just
//      read the cookie: anyone can write a cookie, Supabase's SSR guide).
//      If the token has expired, the client first swaps the refresh token
//      for a new pair and calls setAll with the new cookies.
//   3. setAll writes the new cookies twice:
//      - onto the request, so the page rendered for this same request sees
//        the new tokens (next-intl copies the request's headers onward);
//      - onto the response (applyTo), so the browser stores them. Supabase
//        also passes cache headers here, so no CDN keeps a response that
//        sets someone's session cookies.
// What can go wrong: if a response other than the one passed to applyTo is
// returned, the browser never gets the new tokens and the next request
// refreshes again with a used refresh token, which can sign the owner out.
// So the proxy calls applyTo on whatever it returns, redirects included.
import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env/public";
import type { Database } from "./database.types";

type CookieToSet = {
  name: string;
  value: string;
  options?: Parameters<NextResponse["cookies"]["set"]>[2];
};

export type ProxySession = {
  /** The signed-in user's id, or null (signed out, expired, or not checked). */
  userId: string | null;
  /** Copies any refreshed cookies and cache headers onto the response. */
  applyTo(response: NextResponse): NextResponse;
};

export async function readProxySession(
  request: NextRequest,
): Promise<ProxySession> {
  let cookiesToSet: CookieToSet[] = [];
  let headersToSet: Record<string, string> = {};

  const supabase = createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookies, headers) {
          for (const { name, value } of cookies)
            request.cookies.set(name, value);
          cookiesToSet = cookies;
          headersToSet = headers;
        },
      },
    },
  );

  // Nothing may run between creating the client and this call: it's what
  // refreshes the session (Supabase's SSR guide).
  const { data, error } = await supabase.auth.getClaims();
  const userId = !error && data?.claims.sub ? data.claims.sub : null;

  return {
    userId,
    applyTo(response) {
      for (const { name, value, options } of cookiesToSet) {
        response.cookies.set(name, value, options);
      }
      for (const [key, value] of Object.entries(headersToSet)) {
        response.headers.set(key, value);
      }
      return response;
    },
  };
}

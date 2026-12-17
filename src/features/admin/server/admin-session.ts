// Who is signed in to the admin, and which shops they may run (Steps 31–33).
//
// Three layers check an admin request, each for its own reason:
//   1. The proxy: signed out → sign-in page (UX: no flash of the admin).
//   2. These helpers, on the server, before a page renders or an action
//      runs. They don't trust the proxy (a missed matcher, a direct server
//      action call).
//   3. RLS in the database: the session client queries as the user, so even
//      a bug here can't show another shop's data.
// getClaims() checks the JWT's signature; cache() makes it one check per
// request however many components ask.
//
// Pages and Server Actions use different helpers:
//   - pages: requireAdminUser() and requireShopMember(slug), which redirect
//     to the sign-in page or answer 404;
//   - Server Actions: getAdminUser() and findMyShop(slug), which return null
//     and let the action answer with a refusal. In Next.js 16 an action
//     can't ask next-intl for the language (`next/root-params`), so it can't
//     build the localized redirect (BUGS 2026-12-12).
import "server-only";
import { cacheLife } from "next/cache";
import { cache } from "react";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { redirect } from "@/features/i18n/navigation";
import { createSessionClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { SIGN_IN_PATH } from "../admin-path";

type SessionClient = Awaited<ReturnType<typeof createSessionClient>>;
export type ShopRole = Database["public"]["Enums"]["shop_role"];
export type MyShop = { id: string; slug: string; name: string; role: ShopRole };

/** The signed-in user's id and email, or null. Safe in actions. */
export const getAdminUser = cache(async () => {
  // getClaims() reads the clock (is the token expired?). With partial
  // prefetching, Next.js may prerender with cookies available ("runtime"
  // prerender), and a clock read there is an error: connection() says this
  // runs only for a real request (it never resolves in a prerender, and
  // resolves at once in a request or a Server Action).
  await connection();
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims.sub) return null;
  return { id: data.claims.sub, email: data.claims.email ?? null };
});

/** Pages only: the signed-in user, or a redirect to the sign-in page. */
export async function requireAdminUser() {
  const user = await getAdminUser();
  if (!user) return redirect({ href: SIGN_IN_PATH, locale: await getLocale() });
  return user;
}

/**
 * The shops the signed-in user belongs to, by name; none when signed out.
 * RLS shows only theirs. Safe in actions.
 */
export const getMyShops = cache(async (): Promise<MyShop[]> => {
  if (!(await getAdminUser())) return [];
  return readMyShops(await createSessionClient());
});

/**
 * The admin home's list: the signed-in user's shops, or null when signed
 * out. Pages only (not actions). Item 6 (14 Dec 2026): going back to "Your
 * shops" from a shop's page showed a skeleton until a server render came
 * back, which on the live site meant a trip from the US servers to the
 * database in Mumbai, sometimes after a cold start.
 *
 * "use cache: private" gives the list a lifetime of 5 minutes, kept in this
 * browser only (never in a server cache, so one owner's shops can't reach
 * another). That makes it part of the route's prefetched App Shell, so a
 * link or Back to "Your shops" shows the cards at once, with no request.
 * Inside the cache scope cookies() and the clock may be read, so this
 * doesn't need connection() as getAdminUser does.
 *
 * What it costs: a shop added or removed shows up to 5 minutes late in a
 * browser that has the list (a reload shows it at once). Access isn't
 * affected: each shop's pages check membership per request
 * (requireShopMember), and RLS decides what data comes back. Signing out
 * sets cookies in a Server Action, which empties the browser's router
 * cache, this list included.
 */
export async function getMyShopsForHome(): Promise<MyShop[] | null> {
  "use cache: private";
  cacheLife({ stale: 300 });
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims.sub) return null;
  return readMyShops(supabase);
}

/** The memberships RLS lets the session see, with each shop, by name. */
async function readMyShops(supabase: SessionClient): Promise<MyShop[]> {
  const { data, error } = await supabase
    .from("shop_members")
    .select("role, shops!inner(id, slug, name)");
  // Thrown to the admin's error page; the code only, no personal data.
  if (error) throw new Error(`shop_members read failed (${error.code})`);
  return data
    .map(({ role, shops }) => ({ ...shops, role }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Actions: the shop at this slug if the signed-in user runs it, or null. */
export async function findMyShop(slug: string): Promise<MyShop | null> {
  return (await getMyShops()).find((s) => s.slug === slug) ?? null;
}

/**
 * Pages only: the shop at /admin/<slug> if the signed-in user is a member,
 * otherwise 404 (a shop they don't run looks the same as one that doesn't
 * exist, so the admin doesn't confirm which shops exist to strangers).
 */
export async function requireShopMember(slug: string): Promise<MyShop> {
  await requireAdminUser();
  const shop = await findMyShop(slug);
  if (!shop) notFound();
  return shop;
}

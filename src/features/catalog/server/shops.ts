// Reading shops for the storefront, cached on the server.
//
// How the cache works, in order:
//   1. `getShop(slug)` checks the slug first (slug.ts). A malformed one
//      returns null without touching the database or the cache, so random
//      URLs can't fill the cache with entries.
//   2. `loadShop` is a "use cache" function: its result is stored, keyed by
//      its argument, and reused by every visitor (the public client sends
//      no cookies, so the answer is the same for everyone).
//   3. At build time, `next build` runs it for each shop listed by
//      `listShopSlugs` (generateStaticParams in the shop layout), so the
//      three demo shops' headers are in the prerendered HTML. `listShops`,
//      the home page's list, is cached the same way.
//   4. The entry lives for `cacheLife("days")`. Shops change rarely (no
//      screen edits them in the MVP); a deploy starts a fresh cache, and
//      anything that edits a shop later calls revalidateTag(shopTag(slug)).
//
// What can go wrong: a database error throws (the error page shows, and
// errors are not cached, so the next visit tries again). An unknown but
// well-formed slug caches `null` for its lifetime.
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { parseSlug } from "../slug";

export type Shop = { slug: string; name: string; city: string };

/** Shops listed and prerendered at most (the landing page's rows too). */
export const SHOP_LIST_LIMIT = 50;

/** The cache tag for one shop's data: revalidate it when the shop changes. */
export function shopTag(slug: string) {
  return `shop:${slug}`;
}

/** The shop with this URL slug, or null if there's no such shop. */
export async function getShop(slug: string): Promise<Shop | null> {
  const valid = parseSlug(slug);
  return valid ? loadShop(valid) : null;
}

async function loadShop(slug: string): Promise<Shop | null> {
  "use cache";
  cacheLife("days");
  cacheTag(shopTag(slug));

  const { data, error } = await createPublicClient()
    .from("shops")
    .select("slug, name, city")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load shop "${slug}": ${error.message}`);
  return data;
}

/**
 * The shops, in name order: the home page's list and the shops to
 * prerender at build time. Capped, so the page and the build stay small
 * however many shops there are; a shop past the cap gets the shared App
 * Shell on its first visit and is cached after it. Tagged "shops", so code
 * that adds a shop later calls revalidateTag("shops").
 */
export async function listShops(): Promise<Shop[]> {
  "use cache";
  cacheLife("days");
  cacheTag("shops");

  const { data, error } = await createPublicClient()
    .from("shops")
    .select("slug, name, city")
    .order("name")
    .limit(SHOP_LIST_LIMIT);
  if (error) throw new Error(`Couldn't list shops: ${error.message}`);
  return data;
}

/** The slugs of listShops(), for generateStaticParams. */
export async function listShopSlugs(): Promise<string[]> {
  return (await listShops()).map((shop) => shop.slug);
}

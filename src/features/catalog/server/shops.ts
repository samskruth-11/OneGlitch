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
//      demo shops' headers are in the prerendered HTML. `listShops`, every
//      shop (the sitemap's list), is cached the same way.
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
import { READ_BATCH, readAll } from "@/lib/supabase/read-all";
import { parseSlug } from "../slug";

export type Shop = { slug: string; name: string; city: string };

/**
 * Shops whose pages `next build` prerenders: a build-time budget, not a
 * limit on what's listed. A shop past it is rendered on its first visit and
 * cached from then on, like any page a build didn't reach.
 */
export const PRERENDER_SHOPS = 50;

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
 * Every shop, in slug order: the sitemap's list, and where the shops to
 * prerender come from. Read in batches by slug (readAll: keyset paging, no
 * cap; the slug is unique, so its own index serves "after this slug", and
 * it's plain [a-z0-9-], safe in a filter). Tagged "shops", so code that adds
 * a shop later calls revalidateTag("shops").
 */
export async function listShops(): Promise<Shop[]> {
  "use cache";
  cacheLife("days");
  cacheTag("shops");

  const client = createPublicClient();
  return readAll(
    async (after) => {
      let batch = client
        .from("shops")
        .select("slug, name, city")
        .order("slug")
        .limit(READ_BATCH);
      if (after) batch = batch.gt("slug", after);
      const { data, error } = await batch;
      if (error) throw new Error(`Couldn't list shops: ${error.message}`);
      return data;
    },
    (shop) => shop.slug,
  );
}

/** The first PRERENDER_SHOPS slugs of listShops(), for generateStaticParams. */
export async function listShopSlugs(): Promise<string[]> {
  return (await listShops()).slice(0, PRERENDER_SHOPS).map((shop) => shop.slug);
}

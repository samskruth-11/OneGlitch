// Does a storefront link point at something real: the shop, and on a
// category or product page that category or product in that shop? Used by
// src/proxy.ts to answer an unknown shop, category or product with a real
// 404 status before the page starts streaming (the page itself can only say
// 200 + noindex; DECISIONS 2026-12-07 and 2026-12-08).
//
// The rule, in order:
//   1. A malformed shop, category or product slug ("Bad..Slug") is missing,
//      with no database call.
//   2. Otherwise one query: the shop by its unique slug, with its category
//      or product of that slug embedded (all indexed). Missing if there's no
//      shop, or the shop has no category or product of that slug.
//   3. If the query fails (database down, network), the answer is "unknown":
//      the request goes on to the page, which has its own not-found and error
//      handling. The check must never turn a working page into a 404.
import "server-only";
import type { StorefrontItem } from "@/features/i18n/shop-path";
import { createPublicClient } from "@/lib/supabase/public";
import { parseSlug } from "../slug";

export type StorefrontCheck = "found" | "missing" | "unknown";

/**
 * True if the shop exists and, when `item` is given, has a category or
 * product with that slug; throws if the database can't be asked.
 */
export type StorefrontLookup = (
  shop: string,
  item: StorefrontItem | null,
) => Promise<boolean>;

export async function checkStorefrontPath(
  raw: { shop: string | undefined; item: StorefrontItem | null },
  lookup: StorefrontLookup = storefrontExists,
): Promise<StorefrontCheck> {
  const shop = parseSlug(raw.shop);
  const itemSlug = raw.item && parseSlug(raw.item.slug);
  if (!shop || (raw.item && !itemSlug)) return "missing";
  const item = raw.item && itemSlug ? { ...raw.item, slug: itemSlug } : null;
  try {
    return (await lookup(shop, item)) ? "found" : "missing";
  } catch {
    return "unknown";
  }
}

/**
 * One query, as the public role (no cookies, no cache). On a category or
 * product page the matching row is embedded and filtered by slug: the
 * filter applies to the embedded rows, not the shop, so a shop without that
 * slug comes back with an empty list. Written out per table (not one query
 * with the table name in a string) so the generated types check each one.
 */
async function storefrontExists(
  shop: string,
  item: StorefrontItem | null,
): Promise<boolean> {
  const shops = createPublicClient().from("shops");
  if (!item) {
    const { data, error } = await shops
      .select("slug")
      .eq("slug", shop)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data !== null;
  }
  const { data, error } =
    item.kind === "category"
      ? await shops
          .select("slug, rows:categories(slug)")
          .eq("slug", shop)
          .eq("categories.slug", item.slug)
          .limit(1, { referencedTable: "categories" })
          .maybeSingle()
      : await shops
          .select("slug, rows:products(slug)")
          .eq("slug", shop)
          .eq("products.slug", item.slug)
          .limit(1, { referencedTable: "products" })
          .maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null && data.rows.length > 0;
}

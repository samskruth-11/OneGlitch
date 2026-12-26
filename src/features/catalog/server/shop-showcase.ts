// Reading the landing page's shop rows, cached on the server.
//
// How the cache works, in order:
//   1. One query: the first SHOWCASE_SHOPS shops by name (slug breaks a tie
//      between two shops of the same name, so the rows are the same on
//      every render), each with its first three categories by `sort` and
//      its first few in-stock products that have a photo, by slug. The
//      filters on `products` narrow the embedded products, not the shops:
//      a shop with nothing in stock still gets its row. A landing page
//      section, so it shows a fixed number of rows on purpose; every shop
//      is still listed in the sitemap (listShops reads them all).
//   2. "use cache": one entry for every visitor (the public client sends
//      no cookies). Prerendered at build time, so the home page stays static.
//   3. Tagged like the data it shows: "shops" (the list, as listShops is),
//      and for each shop listed `shop:<slug>` (its name and city, as
//      getShop is) and `catalogue:<slug>`, the tag the catalogue webhook
//      already expires when a product or category changes, so a new photo
//      or a sold-out product shows up here too without a new deploy. Two
//      tags a shop, added through tagAll (calls of 128, the most one
//      cacheTag() call keeps), so raising SHOWCASE_SHOPS drops none.
//   4. `cacheLife("days")` is the safety net if a webhook call is lost.
//
// What can go wrong: a database error throws (the page's error state shows;
// errors aren't cached, so the next visit tries again). A row of the wrong
// shape throws in toShowcaseShops.
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { SHOWCASE_PHOTOS, toShowcaseShops } from "../shop-showcase";
import type { ShowcaseShop } from "../shop-showcase";
import { tagAll } from "./cache-tags";
import { catalogueTag } from "./catalogue";
import { shopTag } from "./shops";

/** Shop rows on the landing page: a section, not a directory. */
export const SHOWCASE_SHOPS = 50;

/** Categories named in a shop's row: the line stays one short line. */
const SHOWCASE_CATEGORIES = 3;

export async function listShopShowcase(): Promise<ShowcaseShop[]> {
  "use cache";
  cacheLife("days");
  cacheTag("shops");

  const { data, error } = await createPublicClient()
    .from("shops")
    .select(
      "slug, name, city, categories(name, sort), products(slug, name, image_path)",
    )
    .eq("products.in_stock", true)
    .not("products.image_path", "is", null)
    .order("name")
    .order("slug")
    .order("sort", { referencedTable: "categories" })
    .order("slug", { referencedTable: "products" })
    .limit(SHOWCASE_CATEGORIES, { referencedTable: "categories" })
    .limit(SHOWCASE_PHOTOS, { referencedTable: "products" })
    .limit(SHOWCASE_SHOPS);
  if (error) throw new Error(`Couldn't list the shops: ${error.message}`);

  const shops = toShowcaseShops(data);
  tagAll(
    shops.flatMap((shop) => [shopTag(shop.slug), catalogueTag(shop.slug)]),
  );
  return shops;
}

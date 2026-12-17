// Reading the landing page's shop rows, cached on the server.
//
// How the cache works, in order:
//   1. One query: the shops (name order, capped like listShops), each with
//      its first three categories by `sort` and its first few in-stock
//      products that have a photo, by slug, so the rows are the same on
//      every render. The filters on `products` narrow the embedded products,
//      not the shops: a shop with nothing in stock still gets its row.
//   2. "use cache": one entry for every visitor (the public client sends
//      no cookies). Prerendered at build time, so the home page stays static.
//   3. Tagged like the data it shows: "shops" (the list, as listShops is),
//      and for each shop listed `shop:<slug>` (its name and city, as
//      getShop is) and `catalogue:<slug>`, the tag the catalogue webhook
//      already expires when a product or category changes, so a new photo
//      or a sold-out product shows up here too without a new deploy. At
//      most 1 + 2 × SHOP_LIST_LIMIT = 101 tags; one cacheTag() call takes
//      128 (installed Next.js docs), so raising the limit past 63 shops
//      needs the tags split.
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
import { catalogueTag } from "./catalogue";
import { SHOP_LIST_LIMIT, shopTag } from "./shops";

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
    .order("sort", { referencedTable: "categories" })
    .order("slug", { referencedTable: "products" })
    .limit(SHOWCASE_CATEGORIES, { referencedTable: "categories" })
    .limit(SHOWCASE_PHOTOS, { referencedTable: "products" })
    .limit(SHOP_LIST_LIMIT);
  if (error) throw new Error(`Couldn't list the shops: ${error.message}`);

  const shops = toShowcaseShops(data);
  cacheTag(
    ...shops.flatMap((shop) => [shopTag(shop.slug), catalogueTag(shop.slug)]),
  );
  return shops;
}

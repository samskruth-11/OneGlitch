// /sitemap.xml: every storefront page, for search engines (the list itself
// is src/features/catalog/sitemap.ts).
//
// It sits in src/app/, outside [locale], so it has no language segment and
// needs no layout. src/proxy.ts skips it (its matcher leaves out paths with
// a file extension), and Next.js answers /sitemap.xml before trying
// [locale], because a fixed path wins over a dynamic segment.
//
// How it stays fresh, in order:
//   1. `next build` prerenders it ("use cache"): one database read per shop,
//      through the same cached reads the shop pages use, so usually none.
//   2. The entry is tagged "shops" and catalogue:<slug> for every shop
//      (tagAll: in calls of 128, so no shop's tag is dropped). When a
//      product or category changes, the catalogue webhook expires that
//      shop's tag (app/api/webhooks/catalogue), and the next request for
//      the sitemap rebuilds it.
//   3. `cacheLife("days")` is the safety net if a webhook call is lost.
// Every shop (listShops reads them all) and every product of each
// (getCatalogue too), read a few shops at a time (mapLimit). One file holds
// at most 50,000 addresses (the sitemap protocol): sitemapEntries throws
// past that, which fails the build that prerenders this file, and that is
// the point to split it with generateSitemaps.
import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { tagAll } from "@/features/catalog/server/cache-tags";
import {
  catalogueTag,
  getCatalogue,
} from "@/features/catalog/server/catalogue";
import { listShops } from "@/features/catalog/server/shops";
import { type SitemapShop, sitemapEntries } from "@/features/catalog/sitemap";
import { publicEnv } from "@/lib/env/public";
import { mapLimit } from "@/lib/map-limit";

/** Catalogue reads in flight at once while building the sitemap. */
const CATALOGUE_READS_AT_ONCE = 6;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("days");

  const shops = await listShops();
  tagAll(["shops", ...shops.map((shop) => catalogueTag(shop.slug))]);

  // A few catalogues at a time, not one request per shop all at once.
  const withCatalogues = await mapLimit(
    shops,
    CATALOGUE_READS_AT_ONCE,
    async ({ slug }): Promise<SitemapShop | null> => {
      const catalogue = await getCatalogue(slug);
      if (!catalogue) return null;
      return {
        slug,
        categories: catalogue.categories.map((c) => c.slug),
        products: catalogue.products.map((p) => p.slug),
      };
    },
  );
  return sitemapEntries(
    publicEnv.NEXT_PUBLIC_SITE_URL,
    withCatalogues.filter((shop) => shop !== null),
  );
}

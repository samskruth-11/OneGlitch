// The sitemap's entries, as a pure function: which storefront pages search
// engines should know about. src/app/sitemap.ts feeds it the shops and
// their catalogues; this file only turns slugs into absolute URLs.
//
// Listed: the home page, the legal pages, and for each shop its page, each
// category page and each product page (out-of-stock products too: their
// pages exist and say so). Not listed: search (noindex, endless
// combinations), checkout, order pages and the admin (noindex, and
// disallowed in robots.txt).
//
// Paths have no language prefix: English is the only language and has none
// ("as-needed"; DECISIONS 2026-12-13), so no `alternates.languages`.
import type { MetadataRoute } from "next";
import { LEGAL_PAGES, legalPath } from "@/features/legal/pages";
import { categoryPath, productPath, shopPath } from "./paths";

export type SitemapShop = {
  slug: string;
  categories: string[];
  products: string[];
};

/** The most addresses one sitemap file may hold (the sitemap protocol). */
export const SITEMAP_MAX_URLS = 50_000;

/**
 * Every storefront address. Past SITEMAP_MAX_URLS it throws instead of
 * writing a file search engines would reject: `next build` prerenders the
 * sitemap, so the build fails and says why, long before a live request
 * could. That is the point to split it with generateSitemaps.
 */
export function sitemapEntries(
  siteUrl: string,
  shops: SitemapShop[],
): MetadataRoute.Sitemap {
  const count =
    1 +
    LEGAL_PAGES.length +
    shops.reduce(
      (sum, shop) => sum + 1 + shop.categories.length + shop.products.length,
      0,
    );
  if (count > SITEMAP_MAX_URLS) {
    throw new Error(
      `The sitemap would list ${count} addresses, more than the ${SITEMAP_MAX_URLS} one file may hold: split it with generateSitemaps.`,
    );
  }
  const absolute = (path: string) => ({ url: new URL(path, siteUrl).href });
  return [
    absolute("/"),
    ...LEGAL_PAGES.map((page) => absolute(legalPath(page))),
    ...shops.flatMap((shop) => [
      absolute(shopPath(shop.slug)),
      ...shop.categories.map((c) => absolute(categoryPath(shop.slug, c))),
      ...shop.products.map((p) => absolute(productPath(shop.slug, p))),
    ]),
  ];
}

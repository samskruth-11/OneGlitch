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

export function sitemapEntries(
  siteUrl: string,
  shops: SitemapShop[],
): MetadataRoute.Sitemap {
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

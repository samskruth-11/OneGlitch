// robots.txt's rules, as a pure function (src/app/robots.ts serves them).
//
// Search engines may crawl the storefront: home, shops, categories,
// products, search. They're asked to stay out of pages with nothing to
// index or that are private:
//   /api/                       our endpoints
//   /admin                      the owner's area
//   /store/<shop>/checkout      the order form
//   /store/<shop>/order/<token> a private order page (its link is the key)
// Each page rule is repeated with every non-default language prefix; English,
// the only language (DECISIONS 2026-12-13), has none. robots.txt is a request, not a lock: those pages
// are also `noindex`, and the admin and order pages check access on the
// server.
//
// Patterns: `*` matches any run of characters and `$` the end of the URL
// (Google's and Bing's syntax). `checkout$` ends there, so a product slug
// that starts with "checkout" (/p/checkout-bag) is still crawled; order
// pages end in "/order/" plus the token, which a product URL never has.
import type { MetadataRoute } from "next";
import { STORE_SEGMENT } from "@/features/catalog/paths";

type RobotsOptions = {
  siteUrl: string;
  locales: readonly string[];
  defaultLocale: string;
};

export function robotsRules({
  siteUrl,
  locales,
  defaultLocale,
}: RobotsOptions): MetadataRoute.Robots {
  const prefixes = [
    "",
    ...locales.filter((l) => l !== defaultLocale).map((l) => `/${l}`),
  ];
  const store = `/${STORE_SEGMENT}/*`;
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        ...prefixes.flatMap((p) => [
          `${p}/admin`,
          `${p}${store}/checkout$`,
          `${p}${store}/order/`,
        ]),
      ],
    },
    sitemap: new URL("/sitemap.xml", siteUrl).href,
  };
}

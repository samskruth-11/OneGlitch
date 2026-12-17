// /robots.txt: what search engines may crawl (the rules and why are in
// src/config/robots.ts). Outside [locale], like sitemap.ts: it needs no
// layout, the proxy skips it (file extension), and a fixed path beats the
// dynamic [locale] segment. It reads nothing per request, so `next build`
// prerenders it.
import type { MetadataRoute } from "next";
import { robotsRules } from "@/config/robots";
import { routing } from "@/features/i18n/routing";
import { publicEnv } from "@/lib/env/public";

export default function robots(): MetadataRoute.Robots {
  return robotsRules({
    siteUrl: publicEnv.NEXT_PUBLIC_SITE_URL,
    locales: routing.locales,
    defaultLocale: routing.defaultLocale,
  });
}

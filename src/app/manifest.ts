// /manifest.webmanifest (Next.js's file convention: it also adds
// <link rel="manifest"> to every page). Content and rules in
// src/features/pwa/web-manifest.ts. Static: built once at build time.
//
// One manifest for the whole site, in the default language; the proxy
// doesn't run for it (its path has a dot: src/proxy.ts's matcher).
import type { MetadataRoute } from "next";
import { getTranslations } from "next-intl/server";
import { site } from "@/config/site";
import { routing } from "@/features/i18n/routing";
import { themeBackgrounds } from "@/features/pwa/server/theme-colours";
import { webManifest } from "@/features/pwa/web-manifest";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getTranslations({
    locale: routing.defaultLocale,
    namespace: "Metadata",
  });
  return webManifest({
    name: site.name,
    description: t("description"),
    lang: routing.defaultLocale,
    background: themeBackgrounds.light,
  });
}

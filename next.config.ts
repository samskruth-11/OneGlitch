import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { securityHeaders } from "./src/config/security-headers";
import { STORE_SEGMENT } from "./src/features/catalog/paths";
import { productImagesBaseUrl } from "./src/features/catalog/product-image";
import { routing } from "./src/features/i18n/routing";
import {
  SERVICE_WORKER_PATH,
  serviceWorkerHeaders,
} from "./src/features/pwa/service-worker-headers";
// Check environment variables as soon as `next dev` or `next build` starts,
// so a missing value stops everything with a clear message instead of
// breaking one page later.
import { publicEnv } from "./src/lib/env/public";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // `next dev` prints every Server Action call with its arguments by
  // default: that printed an owner's password and would print a shopper's
  // name, phone and address. Off, so no personal data lands in a log.
  logging: { serverFunctions: false },
  // app/global-not-found.tsx: the 404 page for URLs no route matches. Needed
  // because the root layout is inside [locale] (see that file).
  experimental: { globalNotFound: true },
  partialPrefetching: true,
  images: {
    // next/image fetches, resizes and re-encodes photos from this one folder
    // only: our project's product-images bucket. Any other address gets 400,
    // so nobody can use our server to resize images from elsewhere.
    remotePatterns: [
      new URL(`${productImagesBaseUrl(publicEnv.NEXT_PUBLIC_SUPABASE_URL)}**`),
    ],
    // For photos that go through the optimiser (owners' WebP, JPEG and PNG
    // uploads): AVIF where the browser takes it (smaller), WebP otherwise.
    // The AVIF seed photos skip the optimiser (photoServedAsIs) and reach
    // every browser as AVIF: one without AVIF (Safari before 16.4, old
    // Android WebViews) shows their tiles empty. Vercel's optimiser already
    // sent them AVIF unchanged (measured 14 Dec 2026), so that isn't new;
    // WebP originals would fix it (DECISIONS 2026-12-14, open item).
    formats: ["image/avif", "image/webp"],
    // Next.js 16 needs the list; one quality keeps the number of cached
    // versions per photo small.
    qualities: [75],
    // No minimumCacheTTL: a resized photo is cached for the longer of this
    // and the photo's own max-age, and owners' uploads already carry one
    // year (upload-photo.ts).
  },
  // Security headers on every response: pages (prerendered ones too: the
  // headers are added when the file is served, so pages stay static), API
  // routes, images and Next.js's own files. The values and the reasons for
  // each are in src/config/security-headers.ts; a fixed policy rather than
  // a nonce in src/proxy.ts (DECISIONS 2026-12-12, "Security headers").
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
          isDev: process.env.NODE_ENV === "development",
        }),
      },
      // The service worker's file: never kept stale, and its own strict
      // policy. Listed last so its values win over the ones above.
      { source: SERVICE_WORKER_PATH, headers: serviceWorkerHeaders() },
    ];
  },
  // Shop URLs moved from /s/<shop> to /store/<shop> (8 Dec 2026). A
  // permanent (308) redirect keeps every old link and bookmark working and
  // tells search engines the new address. Runs before src/proxy.ts. Kept
  // while old links may be around; removing it later turns them into 404s.
  async redirects() {
    // /s/..., and /<locale>/s/... for each language. English has no prefix
    // ("as-needed"), so /en/s/... goes straight to /store/... in one hop.
    const prefixFor = (locale: string) =>
      locale === routing.defaultLocale ? "" : `/${locale}`;
    const sources = [
      { from: "", to: "" },
      ...routing.locales.map((l) => ({ from: `/${l}`, to: prefixFor(l) })),
    ];
    return sources.map(({ from, to }) => ({
      source: `${from}/s/:path*`,
      destination: `${to}/${STORE_SEGMENT}/:path*`,
      permanent: true,
    }));
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// next-intl's plugin points the library at our per-request settings
// (which locale, which messages).
const withNextIntl = createNextIntlPlugin("./src/features/i18n/request.ts");

export default withNextIntl(nextConfig);

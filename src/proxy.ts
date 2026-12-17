// Proxy: runs on the server before a page renders (Next.js 16's name for
// middleware). Three jobs, in this order:
//
//   0. Admin pages (/admin/..., any language prefix; adminPathFromUrl):
//      check the sign-in session and refresh it if it has expired
//      (readProxySession). Signed out on a protected admin page → redirect
//      to /admin/login?next=<the page>; signed in on the sign-in page →
//      redirect to the admin. Only a UX check: the pages check again on the
//      server, and RLS decides what data anyone gets (SPEC §5).
//      Storefront pages skip this, so they cost no auth call.
//
//   1. A real 404 for unknown shops, categories and products. A shop page
//      streams, so by the time the page finds out one doesn't exist the
//      status (200) has been sent; the proxy answers before that.
//      - Only for shop URLs, with or without a language prefix
//        (/store/<shop>/..., /kn/store/<shop>/c/<category>,
//        /store/<shop>/p/<product>; storefrontPathFromUrl).
//      - Only for full page loads: a typed or pasted URL, a refresh, a
//        bookmark, a search engine, a shared link. In-app navigations and
//        prefetches carry the `rsc` header and skip the check, so a click
//        from the home page costs no database call. Those still show the
//        not-found page if the shop, category or product is gone (the
//        pages' notFound()).
//      - checkStorefrontPath: a malformed slug is missing at once; otherwise
//        one lookup (the shop, with the category or product embedded on
//        their pages). Missing → rewrite to a path no route matches, so
//        Next.js renders app/global-not-found.tsx with status 404 (the
//        address bar keeps the URL). Found, or the database couldn't be
//        asked → on to 2.
//
//   2. Languages (next-intl): /store/kesari-oven is rewritten to
//      /en/store/kesari-oven inside the server, so it reaches app/[locale]/;
//      /en/... is redirected to the URL without the prefix ("as-needed",
//      src/features/i18n/routing.ts). English is the only language
//      (DECISIONS 2026-12-13), so there are no `Link` headers for other
//      languages and no language cookie.
//
// What it costs: one indexed lookup on each full page load of a shop,
// category or product page, known ones included (a proxy can't use
// "use cache").
import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import {
  SIGN_IN_PATH,
  adminPathFromUrl,
  afterSignInPath,
  type AdminPath,
} from "@/features/admin/admin-path";
import { checkStorefrontPath } from "@/features/catalog/server/shop-check";
import { routing } from "@/features/i18n/routing";
import { storefrontPathFromUrl } from "@/features/i18n/shop-path";
import { readProxySession } from "@/lib/supabase/proxy-session";

/** Matches no route (no page under `[locale]` is called this). */
const NOT_FOUND_PATH = `/${routing.defaultLocale}/_unknown-shop`;

const handleI18nRouting = createMiddleware(routing);

export const config = {
  // Every page request; not API routes, Next.js's own files (_next, _vercel),
  // files with an extension (favicon.ico, images, and the PWA's files:
  // /sw.js, /manifest.webmanifest, /icons/*.png, /apple-icon.png; checked
  // in tests/e2e/pwa.spec.ts) or share images: their
  // og:image URL keeps the internal /en/ prefix, which next-intl would
  // answer with a redirect (opengraph-image.tsx next to the product page).
  matcher: "/((?!api|_next|_vercel|.*\\..*|.*opengraph-image).*)",
};

export async function proxy(request: NextRequest) {
  const admin = adminPathFromUrl(request.nextUrl.pathname, routing.locales);
  if (admin) return adminProxy(request, admin);

  const path = storefrontPathFromUrl(request.nextUrl.pathname, routing.locales);
  const isFullPageLoad = !request.headers.has("rsc");

  if (path !== null && isFullPageLoad) {
    if ((await checkStorefrontPath(path)) === "missing") {
      return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
    }
  }
  return handleI18nRouting(request);
}

/** Job 0: see the top of the file. */
async function adminProxy(request: NextRequest, admin: AdminPath) {
  const session = await readProxySession(request);
  const signedIn = session.userId !== null;

  if (!signedIn && admin.page === "protected") {
    const to = new URL(`${admin.prefix}${SIGN_IN_PATH}`, request.url);
    // Without the language prefix: the sign-in action adds the language
    // back when it redirects (next-intl's redirect).
    const page = request.nextUrl.pathname.slice(admin.prefix.length);
    to.searchParams.set("next", page + request.nextUrl.search);
    return session.applyTo(NextResponse.redirect(to));
  }
  if (signedIn && admin.page === "sign-in") {
    const next = afterSignInPath(request.nextUrl.searchParams.get("next"));
    const to = new URL(`${admin.prefix}${next}`, request.url);
    return session.applyTo(NextResponse.redirect(to));
  }
  return session.applyTo(handleI18nRouting(request));
}

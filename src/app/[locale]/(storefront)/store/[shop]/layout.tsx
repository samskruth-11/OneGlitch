// The frame of every shop page: header, main, footer. The header shows the
// app's name; each page starts with its own breadcrumb ("All shops / Kesari
// Oven / ...", ShopBreadcrumb), because only the page knows where it is.
// `(storefront)` is a
// route group: it sorts the storefront's routes into one folder without
// adding to the URL (this file serves /store/kesari-oven/...).
//
// Rendering, in order:
//   1. Build: generateStaticParams lists the shops, and each one's header
//      and footer are prerendered with its name (shops.ts caches the read).
//      One more render with the slug unknown makes the shared "App Shell":
//      the header skeleton, an empty footer, and the page.
//   2. A visit to a listed shop gets its prerendered HTML straight away.
//   3. A shop added after the build: the App Shell first, then the header
//      and footer stream in, and the result is cached for the next visitor.
//   4. A slug that isn't a shop, opened directly: src/proxy.ts answers with
//      the not-found page and a real 404 before this layout runs.
//   5. The same slug reached by an in-app navigation (the proxy skips those),
//      or with the proxy's lookup failing: ShopHeader calls notFound(), which
//      shows the not-found page. The response has already started streaming,
//      so its status stays 200, with a noindex tag
//      (node_modules/next/dist/docs: loading.js, "Status codes").
//
// The layout never awaits `params` itself: the waiting happens inside the
// Suspense boundaries, so the rest of the frame doesn't wait for it.
import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getLocale } from "next-intl/server";
import { Container } from "@/components/ui/container";
import { site } from "@/config/site";
import {
  getShop,
  listShopSlugs,
  shopTag,
} from "@/features/catalog/server/shops";
import { getPathname } from "@/features/i18n/navigation";
import { toCartProducts } from "@/features/cart/cart-products";
import { checkoutPath } from "@/features/catalog/paths";
import { getCatalogue } from "@/features/catalog/server/catalogue";
import { catalogueTopic } from "@/features/catalog-live/catalogue-topic";
import { LiveCatalogue } from "@/features/catalog-live/components/live-catalogue";
import { publicEnv } from "@/lib/env/public";
import { StorefrontFooter } from "@/features/shell/components/storefront-footer";
import {
  MAIN_ID,
  StorefrontHeader,
  StorefrontHeaderSkeleton,
} from "@/features/shell/components/storefront-header";

type Params = LayoutProps<"/[locale]/store/[shop]">["params"];

export async function generateStaticParams() {
  const slugs = await listShopSlugs();
  return slugs.map((shop) => ({ shop }));
}

// Titles: the shop's own pages say "Kesari Oven · Thela"; pages under it
// set their own part ("Cakes", a product's name) and this template adds the
// shop and the app's name. A template replaces the root layout's, not adds
// to it, so the app's name (src/config/site.ts) is repeated here. Cached with the shop's own lifetime and
// tag, so prerendered pages get their titles at build time (the product
// page's comment has the pattern and why both are set).
// Watch out: a title read from the URL is only accepted because every page
// under a shop also reads the URL in its body (inside Suspense). A page whose
// body doesn't (a static "about" page, say) makes `next dev` report "URL data
// in generateMetadata()", and `next build` doesn't catch it (BUGS 2026-12-08).
export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]/store/[shop]">): Promise<Metadata> {
  "use cache";
  const { shop: slug } = await params;
  cacheLife("days");
  cacheTag(shopTag(slug));
  const shop = await getShop(slug);
  if (!shop) return {};
  return {
    title: {
      default: shop.name,
      template: `%s · ${shop.name} · ${site.name}`,
    },
  };
}

async function ShopHeader({ params }: { params: Params }) {
  const slug = (await params).shop;
  // Both cached per shop; the catalogue gives the cart today's names and
  // prices (refreshed by the catalogue webhook like the grid).
  const [shop, catalogue, locale] = await Promise.all([
    getShop(slug),
    getCatalogue(slug),
    getLocale(),
  ]);
  if (!shop) notFound();
  const cartProducts = catalogue
    ? toCartProducts(catalogue, {
        locale,
        supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
      })
    : [];
  return (
    <StorefrontHeader
      shopName={shop.name}
      shopSlug={shop.slug}
      cartProducts={cartProducts}
      // With the language prefix when there is one (/kn/store/...), none in English.
      checkoutHref={getPathname({ href: checkoutPath(shop.slug), locale })}
    />
  );
}

// Keeps the open page's stock and prices current (feature catalog-live).
// Only for a shop that exists (the same cached read as the header): a
// well-formed slug of no shop would have its join refused, and Realtime
// would retry it every few seconds for nothing.
async function ShopLiveCatalogue({ params }: { params: Params }) {
  const shop = await getShop((await params).shop);
  return shop ? <LiveCatalogue topic={catalogueTopic(shop.slug)} /> : null;
}

async function ShopFooter({ params }: { params: Params }) {
  const shop = await getShop((await params).shop);
  return shop ? (
    <StorefrontFooter shopName={shop.name} city={shop.city} />
  ) : null;
}

export default function ShopLayout({
  children,
  modal,
  params,
}: LayoutProps<"/[locale]/store/[shop]">) {
  return (
    <>
      <Suspense fallback={<StorefrontHeaderSkeleton />}>
        <ShopHeader params={params} />
      </Suspense>
      <Container as="main" id={MAIN_ID} className="flex-1 py-6 sm:py-8">
        {children}
      </Container>
      <Suspense fallback={null}>
        <ShopFooter params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <ShopLiveCatalogue params={params} />
      </Suspense>
      {/* The @modal slot: the product quick view, or nothing. Its dialog
          renders in a portal, so where it sits here doesn't matter. */}
      {modal}
    </>
  );
}

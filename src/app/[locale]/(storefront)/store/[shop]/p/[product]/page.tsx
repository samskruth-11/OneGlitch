// One product (/store/kesari-oven/p/black-forest-500g): ProductDetail at the
// top, then "More from <shop>" (up to four other products, findProduct).
//
// Rendering follows the shop page (its comment has the steps):
//   1. Build: generateStaticParams lists every product of each prerendered
//      shop, from the cached catalogue, so these pages are static HTML.
//   2. Everything is read from caches: the shop (name, city) and the
//      catalogue. The webhook expires the catalogue when a product changes,
//      so a new price or description shows on the next visit.
//   3. A product added after the build: the page renders on its first visit
//      and is cached for the next visitor.
// A product that doesn't exist: opened directly, src/proxy.ts answers 404
// before this runs; reached in-app, notFound() shows the not-found page
// (status 200 + noindex, the response is already streaming, as for shops).
import { Suspense } from "react";
import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { AddToCart } from "@/features/cart/components/add-to-cart";
import { cardCartAction } from "@/features/cart/components/card-cart-action";
import { ProductDetail } from "@/features/catalog/components/product-detail";
import { ProductDetailSkeleton } from "@/features/catalog/components/product-detail-skeleton";
import { ProductGrid } from "@/features/catalog/components/product-shelf";
import { ShopBreadcrumb } from "@/features/catalog/components/shop-breadcrumb";
import { localize, localizeOptional } from "@/features/catalog/catalogue";
import { categoryPath, productPath } from "@/features/catalog/paths";
import { productImageUrl } from "@/features/catalog/product-image";
import { findProduct } from "@/features/catalog/product";
import {
  catalogueTag,
  getCatalogue,
} from "@/features/catalog/server/catalogue";
import { getShop } from "@/features/catalog/server/shops";
import { buildCards } from "@/features/catalog/shelves";
import { getPathname } from "@/features/i18n/navigation";
import { publicEnv } from "@/lib/env/public";

type Props = PageProps<"/[locale]/store/[shop]/p/[product]">;

export async function generateStaticParams({
  params,
}: {
  params: { shop: string };
}) {
  const catalogue = await getCatalogue(params.shop);
  return (catalogue?.products ?? []).map((p) => ({ product: p.slug }));
}

// "Black forest cake, 500 g · Kesari Oven · Thela" (the shop layout's
// template adds the rest). Cached, so prerendered pages get their titles at
// build time: a cached generateMetadata on a route with generateStaticParams
// is the installed Next.js guide's pattern (blocking-prerender-metadata-
// runtime). The lifetime and tag are set here, not left to the inner
// getCatalogue: without its own cacheLife a cache falls back to a 15-minute
// profile, and the catalogue tag lets the webhook refresh the title too.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  "use cache";
  const { locale, shop, product } = await params;
  cacheLife("days");
  cacheTag(catalogueTag(shop));
  const catalogue = await getCatalogue(shop);
  const found = catalogue && findProduct(catalogue, product);
  if (!found) return {};
  // The description is what previews and search results show under the
  // title; without one, the root layout's general description stays.
  const description = localizeOptional(found.product.description, locale);
  return {
    title: localize(found.product.name, locale),
    ...(description && { description }),
  };
}

export default function ProductPage({ params }: Props) {
  const t = useTranslations("Product");
  return (
    <Suspense fallback={<ProductDetailSkeleton label={t("loading")} />}>
      <Product params={params} />
    </Suspense>
  );
}

async function Product({ params }: { params: Props["params"] }) {
  const { shop: shopSlug, product: productSlug } = await params;
  const [shop, catalogue, locale, t] = await Promise.all([
    getShop(shopSlug),
    getCatalogue(shopSlug),
    getLocale(),
    getTranslations("Product"),
  ]);
  const found = catalogue && findProduct(catalogue, productSlug);
  if (!shop || !found) notFound();

  const { product, category, related } = found;
  const href = (path: string) => getPathname({ href: path, locale });
  const name = localize(product.name, locale);
  const categoryName = category ? localize(category.name, locale) : null;

  // All shops / the shop / the category (when it has one) / this product.
  const categoryCrumbs =
    category && categoryName
      ? [
          {
            label: categoryName,
            href: href(categoryPath(shop.slug, category.slug)),
          },
        ]
      : [];

  const relatedCards = buildCards(related, {
    locale,
    supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    productHref: (slug) => href(productPath(shop.slug, slug)),
    // Below the fold: the product's own photo is the one to load first.
    priorityCount: 0,
  });

  return (
    <>
      <ProductDetail
        name={name}
        categoryName={categoryName}
        pricePaise={product.pricePaise}
        description={localizeOptional(product.description, locale)}
        imageSrc={productImageUrl(
          publicEnv.NEXT_PUBLIC_SUPABASE_URL,
          product.imagePath,
        )}
        inStock={product.inStock}
        breadcrumb={
          <ShopBreadcrumb shop={shop} between={categoryCrumbs} page={name} />
        }
        facts={[
          [t("delivery"), t("deliveryValue", { city: shop.city })],
          [t("payment"), t("paymentValue")],
        ]}
        labels={{ soldOut: t("soldOut") }}
        action={
          <AddToCart
            shop={shop.slug}
            productId={product.id}
            name={name}
            appearance="page"
          />
        }
      />
      {relatedCards.length > 0 && (
        <section aria-labelledby="more-from-shop" className="mt-16 lg:mt-20">
          <h2 id="more-from-shop" className="font-display text-display-sm">
            {t("moreFrom", { shop: shop.name })}
          </h2>
          <ProductGrid
            items={relatedCards}
            action={cardCartAction(shop.slug)}
            className="mt-5"
          />
        </section>
      )}
    </>
  );
}

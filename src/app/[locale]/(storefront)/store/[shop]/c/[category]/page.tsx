// One category of a shop (/store/kesari-oven/c/breads): the breadcrumb
// (All shops / the shop / this category), the category's name as the page's
// heading, a search bar (searching inside the category, on this
// page: ShopSearchSection), the category row, its products.
//
// Rendering follows the shop page (its comment has the steps): the
// categories of every prerendered shop are listed at build time
// (generateStaticParams, from the cached catalogue), so these pages are
// static HTML with their products; the webhook expires them with the shop's
// catalogue.
//
// A category that doesn't exist: opened directly, src/proxy.ts answers 404
// before this runs; reached in-app, notFound() shows the not-found page
// (status 200 + noindex, the response is already streaming, as for shops).
// A category that exists but has no products right now gets an empty state,
// not a 404: the link is right, the shelf is just empty today.
import { Suspense } from "react";
import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { Store } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cardCartAction } from "@/features/cart/components/card-cart-action";
import { ProductGridSkeleton } from "@/features/catalog/components/product-grid-skeleton";
import { ProductGrid } from "@/features/catalog/components/product-shelf";
import { ShopBreadcrumb } from "@/features/catalog/components/shop-breadcrumb";
import { ShopCategoryNav } from "@/features/catalog/components/shop-category-nav";
import { ShopIntroSkeleton } from "@/features/catalog/components/shop-intro";
import { ShopSearchSection } from "@/features/catalog/components/shop-search-section";
import { localize } from "@/features/catalog/catalogue";
import {
  catalogueTag,
  getCatalogue,
} from "@/features/catalog/server/catalogue";
import { getShop } from "@/features/catalog/server/shops";
import { buildCards } from "@/features/catalog/shelves";
import { productPath, shopPath } from "@/features/catalog/paths";
import { getPathname, Link } from "@/features/i18n/navigation";
import { publicEnv } from "@/lib/env/public";

type Props = PageProps<"/[locale]/store/[shop]/c/[category]">;

export async function generateStaticParams({
  params,
}: {
  params: { shop: string };
}) {
  const catalogue = await getCatalogue(params.shop);
  return (catalogue?.categories ?? []).map((c) => ({ category: c.slug }));
}

// "Cakes · Kesari Oven · Thela" (the shop layout's template adds the rest).
// Cached, with the catalogue's lifetime and tag, like the product page's
// (its comment says why both are set here).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  "use cache";
  const { locale, shop, category: slug } = await params;
  cacheLife("days");
  cacheTag(catalogueTag(shop));
  const catalogue = await getCatalogue(shop);
  const category = catalogue?.categories.find((c) => c.slug === slug);
  return category ? { title: localize(category.name, locale) } : {};
}

export default function CategoryPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <>
          <ShopIntroSkeleton />
          <ProductGridSkeleton className="mt-6" />
        </>
      }
    >
      <CategoryProducts params={params} />
    </Suspense>
  );
}

async function CategoryProducts({ params }: { params: Props["params"] }) {
  const { shop, category: slug } = await params;
  // The shop's row is only for its name in the breadcrumb (a cached read).
  const [shopRow, catalogue, locale, t] = await Promise.all([
    getShop(shop),
    getCatalogue(shop),
    getLocale(),
    getTranslations("Catalogue"),
  ]);
  const category = catalogue?.categories.find((c) => c.slug === slug);
  const products =
    catalogue?.products.filter((p) => p.categorySlug === slug) ?? [];
  if (!shopRow || !catalogue || !category) notFound();

  const cards = buildCards(products, {
    locale,
    supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    productHref: (product) =>
      getPathname({ href: productPath(shop, product), locale }),
  });

  const name = localize(category.name, locale);
  const nav = (
    <ShopCategoryNav
      shop={shop}
      catalogue={catalogue}
      locale={locale}
      current={slug}
      className="mt-4"
    />
  );

  return (
    <>
      <ShopBreadcrumb shop={shopRow} page={name} />
      <h1 className="font-display text-display-md">{name}</h1>
      {cards.length > 0 ? (
        <ShopSearchSection
          shop={shop}
          locale={locale}
          products={products}
          category={{ slug, name }}
          nav={nav}
        >
          <ProductGrid
            items={cards}
            cardTitleAs="h2"
            action={cardCartAction(shop)}
            className="mt-6"
          />
        </ShopSearchSection>
      ) : (
        // Nothing to search: the row, then a way back to the whole shop.
        <>
          {nav}
          <EmptyState
            icon={<Store />}
            title={t("emptyCategoryTitle")}
            description={t("emptyCategoryDescription")}
            action={
              <Button asChild variant="outline">
                <Link href={shopPath(shop)}>{t("seeAll")}</Link>
              </Button>
            }
          />
        </>
      )}
    </>
  );
}

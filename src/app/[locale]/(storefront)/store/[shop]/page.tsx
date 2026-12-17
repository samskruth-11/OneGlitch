// A shop's first page: a search bar, the category row and its products, one
// shelf per category. Searching swaps the shelves for results on this same
// page, in the browser (ShopSearchSection; its comment has the steps), so
// the page itself never reads the query and stays static.
//
// Rendering, in order:
//   1. The heading renders at once; the shelves sit in a Suspense boundary
//      with the grid skeleton as its fallback.
//   2. ShopShelves awaits the slug and reads the catalogue from the cache
//      (getCatalogue, src/features/catalog/server/catalogue.ts). For the
//      shops listed at build time (the layout's generateStaticParams) this
//      happens during `next build`, so the page is static HTML with the
//      products in it.
//   3. A shop added later: the skeleton first, then the shelves stream in
//      and are cached for the next visitor.
//   4. When a product or category changes, the database calls our webhook,
//      which expires the shop's catalogue tag; the next visit renders fresh
//      shelves (app/api/webhooks/catalogue).
// An unknown shop never gets here with a 200 by design: the proxy answers
// 404 first, and the layout's notFound() covers in-app navigations.
import { Suspense } from "react";
import { Store } from "lucide-react";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { cardCartAction } from "@/features/cart/components/card-cart-action";
import { ProductGridSkeleton } from "@/features/catalog/components/product-grid-skeleton";
import { ProductShelf } from "@/features/catalog/components/product-shelf";
import { ShopCategoryNav } from "@/features/catalog/components/shop-category-nav";
import { ShopSearchSection } from "@/features/catalog/components/shop-search-section";
import { getCatalogue } from "@/features/catalog/server/catalogue";
import { buildShelves } from "@/features/catalog/shelves";
import { productPath } from "@/features/catalog/paths";
import { getPathname } from "@/features/i18n/navigation";
import { publicEnv } from "@/lib/env/public";

type Params = PageProps<"/[locale]/store/[shop]">["params"];

export default function ShopPage({
  params,
}: PageProps<"/[locale]/store/[shop]">) {
  const t = useTranslations("Shop");

  return (
    <>
      <h1 className="font-display text-display-md">{t("productsHeading")}</h1>
      <Suspense fallback={<ProductGridSkeleton className="mt-6" />}>
        <ShopShelves params={params} />
      </Suspense>
    </>
  );
}

async function ShopShelves({ params }: { params: Params }) {
  const { shop } = await params;
  const [catalogue, locale, t] = await Promise.all([
    getCatalogue(shop),
    getLocale(),
    getTranslations("Shop"),
  ]);
  if (!catalogue) notFound();

  const shelves = buildShelves(catalogue, {
    locale,
    supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    productHref: (product) =>
      getPathname({ href: productPath(shop, product), locale }),
  });

  if (shelves.length === 0) {
    return (
      <EmptyState
        icon={<Store />}
        title={t("emptyTitle")}
        description={t("emptyDescription")}
      />
    );
  }

  return (
    <ShopSearchSection
      shop={shop}
      locale={locale}
      products={catalogue.products}
      category={null}
      nav={
        <ShopCategoryNav
          shop={shop}
          catalogue={catalogue}
          locale={locale}
          current={null}
          className="mt-4"
        />
      }
    >
      <div className="mt-6 flex flex-col gap-10">
        {shelves.map((shelf) => (
          <ProductShelf
            // "_other" can't clash with a category: slugs have no underscore.
            key={shelf.slug ?? "_other"}
            id={shelf.slug ?? "_other"}
            title={shelf.title ?? t("otherShelf")}
            items={shelf.items}
            action={cardCartAction(shop)}
          />
        ))}
      </div>
    </ShopSearchSection>
  );
}

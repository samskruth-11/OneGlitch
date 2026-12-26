// The product quick view: a tap on a product card inside a shop opens the
// product in a pop-up over the page instead of leaving it.
//
// How, in order:
//   1. `@modal` is a slot of the shop layout (it renders `{modal}` beside
//      `{children}`); `(.)p/[product]` intercepts the route p/[product] one
//      level down from the shop, i.e. /store/<shop>/p/<product>.
//   2. Only client-side navigations are intercepted: a card click (Link) on
//      the shop, category or search page, or "More from <shop>" on a product
//      page. The URL changes to the product's; the page underneath stays,
//      with its scroll position.
//   3. A full page load of that URL (typed, shared, refreshed, "See full
//      details") is not intercepted: the real product page renders, and
//      this slot shows default.tsx (nothing).
//   4. Closing (QuickViewDialog) goes back in history; navigating anywhere
//      else in the shop matches the slot's page.tsx or [...rest] (nothing).
// Data comes from the same caches as the product page. An unknown product
// shows the not-found page, as the product page would.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AddToCart } from "@/features/cart/components/add-to-cart";
import { ProductQuickView } from "@/features/catalog/components/product-quick-view";
import { QuickViewDialog } from "@/features/catalog/components/quick-view-dialog";
import { localize, localizeOptional } from "@/features/catalog/catalogue";
import { productPath } from "@/features/catalog/paths";
import { productImageUrl } from "@/features/catalog/product-image";
import { findProduct } from "@/features/catalog/product";
import { getCatalogue } from "@/features/catalog/server/catalogue";
import { getPathname } from "@/features/i18n/navigation";
import { publicEnv } from "@/lib/env/public";

type Props = PageProps<"/[locale]/store/[shop]/p/[product]">;

export default function QuickViewPage({ params }: Props) {
  // No fallback: the data is cached, and a skeleton flashing for a moment
  // before the pop-up would be noise.
  return (
    <Suspense>
      <QuickView params={params} />
    </Suspense>
  );
}

async function QuickView({ params }: { params: Props["params"] }) {
  const { shop, product: productSlug } = await params;
  const [catalogue, locale, t] = await Promise.all([
    getCatalogue(shop),
    getLocale(),
    getTranslations("Product"),
  ]);
  const found = catalogue && findProduct(catalogue, productSlug);
  if (!found) notFound();

  const { product, category } = found;
  const description = localizeOptional(product.description, locale);

  return (
    <QuickViewDialog hasDescription={description !== null}>
      <ProductQuickView
        name={localize(product.name, locale)}
        categoryName={category ? localize(category.name, locale) : null}
        pricePaise={product.pricePaise}
        description={description}
        imageSrc={productImageUrl(
          publicEnv.NEXT_PUBLIC_SUPABASE_URL,
          product.imagePath,
        )}
        inStock={product.inStock}
        href={getPathname({ href: productPath(shop, product.slug), locale })}
        labels={{ soldOut: t("soldOut"), details: t("details") }}
        action={
          <AddToCart
            shop={shop}
            productId={product.id}
            name={localize(product.name, locale)}
            appearance="page"
          />
        }
      />
    </QuickViewDialog>
  );
}

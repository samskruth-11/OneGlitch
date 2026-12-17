// The product page's loading state. Without this file the shop's own
// loading.tsx (a heading and a product grid) would show while a product
// page loads: the wrong shape, so the page would jump when it arrived.
// Next.js wraps page.tsx in a Suspense boundary with this as the fallback,
// inside the shop layout, so the header (name, cart) shows at once.
//
// Product pages are prerendered, and the browser prefetches a card's page
// when the card scrolls into view, so this mostly shows on a slow
// connection or for a product added after the build.
import { useTranslations } from "next-intl";
import { ProductDetailSkeleton } from "@/features/catalog/components/product-detail-skeleton";

export default function ProductLoading() {
  const t = useTranslations("Product");
  return <ProductDetailSkeleton label={t("loading")} />;
}

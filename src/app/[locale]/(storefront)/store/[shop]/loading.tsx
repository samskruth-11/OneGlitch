// The shop page's loading state. Next.js wraps page.tsx in a Suspense
// boundary with this as the fallback, inside the shop layout, so the header
// (the app's name, the cart) shows at once and only the page's own content
// waits: the breadcrumb, the shop's name and the product grid.
//
// The page is static for every listed shop, so this shows only on a slow
// client-side navigation, or for a shop added after the build.
import { ProductGridSkeleton } from "@/features/catalog/components/product-grid-skeleton";
import { ShopIntroSkeleton } from "@/features/catalog/components/shop-intro";

export default function ShopLoading() {
  return (
    <>
      <ShopIntroSkeleton />
      <ProductGridSkeleton className="mt-6" />
    </>
  );
}

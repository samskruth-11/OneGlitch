// The shop page's loading state. Next.js wraps page.tsx in a Suspense
// boundary with this as the fallback, inside the shop layout, so the header
// (name, cart) shows at once and only the product grid waits.
//
// Today the page is static, so this shows only on a slow client-side
// navigation; from Step 22 the grid streams in from the database behind it.
import { useTranslations } from "next-intl";
import { ProductGridSkeleton } from "@/features/catalog/components/product-grid-skeleton";

export default function ShopLoading() {
  const t = useTranslations("Shop");

  return (
    <>
      <h1 className="font-display text-display-md">{t("productsHeading")}</h1>
      <ProductGridSkeleton className="mt-6" />
    </>
  );
}

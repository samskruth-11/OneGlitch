// The checkout's loading state. Without this file the shop's own
// loading.tsx (a heading and a product grid) would show while the checkout
// loads: the wrong shape. The same breadcrumb row, heading and skeleton as
// the page's own Suspense fallbacks, so nothing moves when the page arrives.
import { useTranslations } from "next-intl";
import { BreadcrumbSkeleton } from "@/components/ui/breadcrumb";
import { CheckoutSkeleton } from "@/features/checkout/components/checkout-skeleton";

export default function CheckoutLoading() {
  const t = useTranslations("Checkout");
  return (
    <>
      <BreadcrumbSkeleton />
      <h1 className="font-display text-display-md">{t("title")}</h1>
      <CheckoutSkeleton label={t("loading")} className="mt-6" />
    </>
  );
}

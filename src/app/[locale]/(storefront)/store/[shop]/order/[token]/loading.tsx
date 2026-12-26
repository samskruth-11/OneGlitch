// The order page's loading state. Without this file the shop's own
// loading.tsx (a heading and a product grid) would show: the wrong shape.
// The same breadcrumb row and skeleton as the page's own Suspense fallback.
import { useTranslations } from "next-intl";
import { BreadcrumbSkeleton } from "@/components/ui/breadcrumb";
import { OrderStatusSkeleton } from "@/features/orders/components/order-status-skeleton";

export default function OrderLoading() {
  const t = useTranslations("Order");
  return (
    <>
      <BreadcrumbSkeleton />
      <OrderStatusSkeleton label={t("loading")} />
    </>
  );
}

"use client";

// The shop page's error state. It replaces only the page, inside the shop
// layout, so the header (name, cart) and footer stay and the shopper can
// still reach their cart. Errors in the header itself reach app/error.tsx.
// Same steps and logging as app/error.tsx.
import { useTranslations } from "next-intl";
import { ErrorView, useLogError } from "@/features/shell/components/error-view";

export default function ShopError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useLogError(error, "Shop page");
  const t = useTranslations("Shop");

  return (
    <ErrorView
      titleAs="h1"
      title={t("errorTitle")}
      description={t("errorDescription")}
      onRetry={retry}
    />
  );
}

"use client";

// The orders board's error state: the first page couldn't be read (the
// database, the network) or a row didn't match the expected shape (the
// Zod check in admin-order.ts). It replaces only the page, inside the admin
// layout, so the header and Sign out stay. Same steps, logging and words
// as the products pages' error state.
import { useTranslations } from "next-intl";
import { ErrorView, useLogError } from "@/features/shell/components/error-view";

export default function OrdersError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useLogError(error, "Admin orders");
  const t = useTranslations("Error");

  return (
    <ErrorView
      titleAs="h1"
      title={t("title")}
      description={t("description")}
      onRetry={retry}
    />
  );
}

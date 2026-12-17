"use client";

// The products pages' error state (a read failed: the database, the
// network). It replaces only the page, inside the admin layout, so the
// header and Sign out stay. Same steps and logging as app/error.tsx, and
// the same words (the `Error` group the root layout already sends).
import { useTranslations } from "next-intl";
import { ErrorView, useLogError } from "@/features/shell/components/error-view";

export default function ProductsError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useLogError(error, "Admin products");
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

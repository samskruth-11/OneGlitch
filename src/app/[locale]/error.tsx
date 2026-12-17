"use client";

// The error page for anything that throws while rendering a page or a
// nested layout (the shop layout's header, for example). Next.js wraps each
// segment in a React error boundary; this file is the root segment's.
// Errors in the root layout itself go to global-error.tsx.
//
// What happens, in order:
//   1. Something throws (a database read fails, a bug).
//   2. Next.js renders this component in place of the segment, inside the
//      root layout, so the theme and fonts still apply.
//   3. "Try again" calls retry(): the segment is fetched and rendered again,
//      and replaces this page if it works.
// Only the error's digest is logged (useLogError).
import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";
import { ErrorView, useLogError } from "@/features/shell/components/error-view";

export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useLogError(error, "Page");
  const t = useTranslations("Error");

  return (
    <Container as="main" className="flex flex-1 items-center justify-center">
      <ErrorView
        title={t("title")}
        description={t("description")}
        onRetry={retry}
      />
    </Container>
  );
}

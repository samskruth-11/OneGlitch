"use client";

// ErrorView: what an error page shows: what went wrong in plain words, a
// "Try again" button and a way home. The app's error.tsx files render it;
// they are Client Components because React error boundaries run in the
// browser, so this is one too.
//
// "Try again" calls Next.js's `retry()`, which fetches and renders the
// failed part of the page again; on a phone with a flaky connection that
// often just works. The error's details are never shown: in production
// Next.js replaces a server error's message with a generic one and a
// `digest`, an id that matches the server's log.
import { useEffect } from "react";
import Link from "next/link";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { site } from "@/config/site";

/**
 * Logs that a page failed, with the error's digest only (the id that
 * matches the server's log), never the error itself, which could carry
 * personal data. For the error.tsx files.
 */
export function useLogError(error: unknown, where: string) {
  useEffect(() => {
    const digest =
      error instanceof Error && "digest" in error ? error.digest : undefined;
    console.error(`${where} failed to render`, { digest });
  }, [error, where]);
}

type ErrorViewProps = {
  title: string;
  description: string;
  /** Renders the failed segment again (Next.js passes it to error.tsx). */
  onRetry: () => void;
  /** h1 when it replaces the whole page, h2 inside a page's frame. */
  titleAs?: "h1" | "h2";
};

export function ErrorView({
  title,
  description,
  onRetry,
  titleAs = "h1",
}: ErrorViewProps) {
  return (
    <EmptyState
      titleAs={titleAs}
      icon={<TriangleAlert />}
      title={title}
      description={description}
      action={
        <div className="flex flex-col items-center gap-2 sm:flex-row">
          <Button onClick={onRetry}>
            <RotateCw aria-hidden />
            Try again
          </Button>
          <Button asChild variant="ghost">
            <Link href="/">Go to {site.name}&rsquo;s home page</Link>
          </Button>
        </div>
      }
    />
  );
}

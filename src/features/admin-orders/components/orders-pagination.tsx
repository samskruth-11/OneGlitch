"use client";

// OrdersPagination: "Showing 21–30 of 10,003", then Newest, Previous and
// Next, under the orders table. Pages are keyset pages (board-cursor.ts):
// each link names the order a page starts after, so there are no page
// numbers to jump to, but the range still says where the page sits.
//
// - Every link is a real link (`href` gives "?before=…"), so opening one in
//   a new tab, copying it or reading it out works as for any link. A plain
//   click is handed to `onPage` instead, which changes the URL without a
//   server round trip (the board reads the page from the URL).
// - Screen readers: a <nav> named "Pagination"; "Showing 21–30 of N" is a
//   live region, so a page change is read out; Previous and Next at either
//   end are marked disabled instead of vanishing, so the layout doesn't
//   jump and focus stays put. Newest shows only when Previous isn't
//   already page 1.
import { ChevronLeft, ChevronRight, ChevronsLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import type { MouseEvent, ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { BoardCursor, PageTarget } from "../board-cursor";
import { isPlainClick } from "../plain-click";

export type OrdersPaginationProps = {
  /** The page's first and last order, 1-based; null for an empty page. */
  range: { first: number; last: number } | null;
  total: number;
  /** Previous (newer orders) and Next (older); null at either end. */
  newer: PageTarget | null;
  older: PageTarget | null;
  /** The link to a page ("?before=…"; page 1 for null). */
  href: (to: BoardCursor | null) => string;
  /** A plain click on a link: show that page. */
  onPage: (to: BoardCursor | null) => void;
  className?: string;
};

export function OrdersPagination({
  range,
  total,
  newer,
  older,
  href,
  onPage,
  className,
}: OrdersPaginationProps) {
  const t = useTranslations("AdminOrders.pagination");

  // New tab, new window, download: leave those to the browser.
  const go =
    (to: BoardCursor | null) => (event: MouseEvent<HTMLAnchorElement>) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      onPage(to);
    };

  return (
    <nav
      aria-label={t("label")}
      className={cn(
        "flex flex-col items-center gap-3 sm:flex-row sm:justify-between",
        className,
      )}
    >
      {/* A live region: the new range is read out after a page change. */}
      <p role="status" className="text-sm text-muted-foreground tabular-nums">
        {range && t("showing", { ...range, total })}
      </p>
      <ul className="flex flex-wrap items-center justify-center gap-1">
        {newer && newer.to !== null && (
          <li>
            <a
              href={href(null)}
              onClick={go(null)}
              className={cn(buttonVariants({ variant: "ghost" }), "pl-2")}
            >
              <ChevronsLeft aria-hidden />
              {t("newest")}
            </a>
          </li>
        )}
        <li>
          <Step target={newer} href={href} go={go} rel="prev">
            <ChevronLeft aria-hidden />
            {t("previous")}
          </Step>
        </li>
        <li>
          <Step target={older} href={href} go={go} rel="next">
            {t("next")}
            <ChevronRight aria-hidden />
          </Step>
        </li>
      </ul>
    </nav>
  );
}

/** Previous or Next: a link, or a disabled-looking label at either end. */
function Step({
  target,
  href,
  go,
  rel,
  children,
}: {
  target: PageTarget | null;
  href: (to: BoardCursor | null) => string;
  go: (
    to: BoardCursor | null,
  ) => (event: MouseEvent<HTMLAnchorElement>) => void;
  rel: "prev" | "next";
  children: ReactNode;
}) {
  const style = cn(
    buttonVariants({ variant: "outline" }),
    rel === "prev" ? "pl-3" : "pr-3",
  );
  // At either end: the same <a>, without href (nowhere to go), still
  // focusable and named a link, marked disabled. Swapping it for a <span>
  // dropped keyboard focus to the document when the last press reached the
  // end, and a span's aria-disabled isn't announced.
  if (target === null) {
    return (
      <a
        role="link"
        aria-disabled="true"
        tabIndex={0}
        className={cn(style, "cursor-not-allowed opacity-50")}
      >
        {children}
      </a>
    );
  }
  return (
    <a
      href={href(target.to)}
      onClick={go(target.to)}
      rel={rel}
      className={style}
    >
      {children}
    </a>
  );
}

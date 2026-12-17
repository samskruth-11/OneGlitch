"use client";

// OrdersPagination: "Showing 21–30 of 10,003", then Previous, the page
// numbers and Next, under the orders table (item 10, 14 Dec 2026).
//
// - Every page is a real link (`href` gives "?page=4"), so opening one in
//   a new tab, copying it or reading it out works as for any link. A plain
//   click is handed to `onPage` instead, which changes the URL without a
//   server round trip (the board reads the page from the URL).
// - Screen readers: a <nav> named "Pagination"; the current page has
//   aria-current="page"; number links say "Page 4"; "Showing 21–30 of N"
//   is a live region, so a page change is read out; the gaps are hidden
//   (they're just "…"); Previous and Next on the first and last page are
//   marked disabled instead of vanishing, so the layout doesn't jump.
// - Phone: the numbers would wrap, so they give way to "Page 3 of 1,001"
//   between Previous and Next.
// Page numbers come from pageItems (order-pages.ts): first, last, the
// current page and its neighbours.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type { MouseEvent, ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { pageCount, pageItems, showingRange } from "../order-pages";
import { isPlainClick } from "../plain-click";

export type OrdersPaginationProps = {
  page: number;
  total: number;
  /** The link to a page ("?page=4"). */
  href: (page: number) => string;
  /** A plain click on a page link: show that page. */
  onPage: (page: number) => void;
  className?: string;
};

export function OrdersPagination({
  page,
  total,
  href,
  onPage,
  className,
}: OrdersPaginationProps) {
  const t = useTranslations("AdminOrders.pagination");
  const count = pageCount(total);
  const range = showingRange(page, total);

  // New tab, new window, download: leave those to the browser.
  const go = (to: number) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    // The page already on screen: nothing to do, and no second history
    // entry for the same page.
    if (to !== page) onPage(to);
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
      <ul className="flex items-center gap-1">
        <li>
          <Step to={page > 1 ? page - 1 : null} href={href} go={go} rel="prev">
            <ChevronLeft aria-hidden />
            {t("previous")}
          </Step>
        </li>
        <li className="px-2 text-sm text-muted-foreground tabular-nums sm:hidden">
          {t("pageOf", { page: Math.min(page, count), count })}
        </li>
        {pageItems(page, count).map((item, i) =>
          item === "gap" ? (
            <li
              key={`gap-${i}`}
              aria-hidden
              className="hidden w-8 text-center text-muted-foreground sm:block"
            >
              …
            </li>
          ) : (
            <li key={item} className="hidden sm:block">
              <a
                href={href(item)}
                onClick={go(item)}
                aria-current={item === page ? "page" : undefined}
                aria-label={t("page", { page: item })}
                className={cn(
                  buttonVariants({
                    variant: item === page ? "primary" : "ghost",
                    size: "icon",
                  }),
                  "w-auto min-w-11 px-3 tabular-nums",
                )}
              >
                {item.toLocaleString("en-IN")}
              </a>
            </li>
          ),
        )}
        <li>
          <Step
            to={page < count ? page + 1 : null}
            href={href}
            go={go}
            rel="next"
          >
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
  to,
  href,
  go,
  rel,
  children,
}: {
  to: number | null;
  href: (page: number) => string;
  go: (to: number) => (event: MouseEvent<HTMLAnchorElement>) => void;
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
  if (to === null) {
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
    <a href={href(to)} onClick={go(to)} rel={rel} className={style}>
      {children}
    </a>
  );
}

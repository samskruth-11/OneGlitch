// Breadcrumb: where this page sits ("All shops / Kesari Oven / Breads"), as
// links back up, ending in the page itself as plain text.
//
// - A <nav> landmark with its own name, an ordered list inside (the order
//   is the meaning), and `aria-current="page"` on the last item, so a screen
//   reader says where the trail ends.
// - One line, never two: on a narrow phone the names shorten with "…"
//   instead of wrapping (the first link keeps its full width; the page's own
//   name is the heading right below, so nothing is lost).
// - Each link is 44px tall, the size of a comfortable tap; the text is small.
// - The schema.org attributes (itemScope, itemProp) say "this is a
//   breadcrumb" to search engines, which can then show the trail under the
//   page's title. They are attributes on the HTML that is already here:
//   no script, nothing extra for the browser to run. The <meta> tags carry
//   each item's position; React leaves a <meta> with `itemProp` where it is
//   written (others are moved to <head>).
//
// A Server Component: no state, no JavaScript shipped.
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Skeleton } from "./skeleton";

/** A link in the trail: the words and where they go. */
export type Crumb = { label: string; href: string };

type BreadcrumbProps = {
  /** The landmark's name for screen readers: "Breadcrumb". */
  label: string;
  /** The pages above this one, outermost first. */
  crumbs: Crumb[];
  /** This page's own name. */
  current: string;
  className?: string;
};

const rowClasses = "flex min-h-11 items-center";
const LIST_ITEM = "https://schema.org/ListItem";

export function Breadcrumb({
  label,
  crumbs,
  current,
  className,
}: BreadcrumbProps) {
  return (
    <nav aria-label={label} data-slot="breadcrumb" className={className}>
      <ol
        itemScope
        itemType="https://schema.org/BreadcrumbList"
        className={cn(rowClasses, "gap-2 text-sm text-muted-foreground")}
      >
        {crumbs.map((crumb, index) => (
          <li
            key={crumb.href}
            itemProp="itemListElement"
            itemScope
            itemType={LIST_ITEM}
            // min-w-0 lets a long name shrink; the first link never does.
            className={cn(
              "flex min-w-0 items-center gap-2",
              index === 0 && "shrink-0",
            )}
          >
            <Link
              href={crumb.href}
              itemProp="item"
              className="inline-flex min-h-11 min-w-0 items-center rounded-sm underline-offset-4 hover:text-foreground hover:underline"
            >
              <span itemProp="name" className="truncate">
                {crumb.label}
              </span>
            </Link>
            <meta itemProp="position" content={String(index + 1)} />
            <span aria-hidden>/</span>
          </li>
        ))}
        <li
          aria-current="page"
          itemProp="itemListElement"
          itemScope
          itemType={LIST_ITEM}
          className="min-w-0 truncate text-foreground"
        >
          <span itemProp="name">{current}</span>
          <meta itemProp="position" content={String(crumbs.length + 1)} />
        </li>
      </ol>
    </nav>
  );
}

/** While the trail's names load: the same row height, so nothing moves. */
export function BreadcrumbSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn(rowClasses, className)}>
      <Skeleton className="h-4 w-48 max-w-full" />
    </div>
  );
}

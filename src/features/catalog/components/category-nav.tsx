// CategoryNav: the shop's categories as a row of links ("All", "Breads",
// "Cakes"...), the current one filled. A Server Component: plain links, no
// JavaScript; each category is its own prerendered page
// (/store/<shop>/c/<category>).
//
// - A <nav> named by `label`, so screen readers list it among the page's
//   landmarks ("Categories, navigation").
// - The current link has aria-current="page": announced as "current page",
//   and the filled style keys off the same attribute, so the look and the
//   announcement can't disagree.
// - On a phone the row scrolls sideways instead of wrapping onto several
//   lines; the padding keeps focus rings from being cut off by the scroll
//   container's edge.
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type CategoryNavItem = {
  key: string;
  label: string;
  href: string;
  current: boolean;
};

type CategoryNavProps = {
  /** The nav's accessible name ("Categories"). */
  label: string;
  items: CategoryNavItem[];
  className?: string;
};

export function CategoryNav({ label, items, className }: CategoryNavProps) {
  return (
    <nav aria-label={label} className={className}>
      <ul role="list" className="-m-1 flex gap-2 overflow-x-auto p-1">
        {items.map((item) => (
          <li key={item.key} className="shrink-0">
            <Link
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground",
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

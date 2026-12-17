// ProductGrid: products as cards on the shop grid. ProductShelf: a grid
// under a category's name, one per category on the shop's first page.
// Server Components (markup only).
//
// - The cards are a list (`<ul>`), so a screen reader says "list, 8 items"
//   before reading them; `role="list"` keeps that in Safari, which drops
//   list semantics when the bullets are styled away.
// - Headings follow the page: h1 the page, h2 each shelf, h3 each product
//   (inside ProductCard). A grid straight under the page's h1 (a category
//   page, search results) gives its cards h2 instead, so no level is skipped.
// - The grid's columns and gaps are the skeleton's (productGridClasses), so
//   nothing jumps when the cards replace it.
// - `action` builds each card's control (the add-to-cart button; Step 25),
//   so these components don't know about the cart.
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { ProductCardItem } from "../shelves";
import { ProductCard } from "./product-card";
import { productGridClasses } from "./product-grid-skeleton";

type ProductGridProps = {
  items: ProductCardItem[];
  /** h2 when the grid sits right under the page's h1. */
  cardTitleAs?: "h2" | "h3";
  /** Each card's control, built from its item (shown when in stock). */
  action?: (item: ProductCardItem) => ReactNode;
  className?: string;
};

export function ProductGrid({
  items,
  cardTitleAs,
  action,
  className,
}: ProductGridProps) {
  return (
    <ul role="list" className={cn(productGridClasses, className)}>
      {items.map((item) => {
        const { key, ...card } = item;
        return (
          <li key={key}>
            <ProductCard
              {...card}
              titleAs={cardTitleAs}
              action={action?.(item)}
            />
          </li>
        );
      })}
    </ul>
  );
}

type ProductShelfProps = {
  title: string;
  /** Becomes the heading's id, so the section is named by it. */
  id: string;
  items: ProductCardItem[];
  action?: ProductGridProps["action"];
  className?: string;
};

export function ProductShelf({
  title,
  id,
  items,
  action,
  className,
}: ProductShelfProps) {
  const headingId = `shelf-${id}`;
  return (
    <section aria-labelledby={headingId} className={className}>
      <h2 id={headingId} className="font-display text-display-xs">
        {title}
      </h2>
      <ProductGrid items={items} action={action} className="mt-4" />
    </section>
  );
}

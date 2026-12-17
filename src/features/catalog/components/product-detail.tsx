// ProductDetail: the top of a product page (Step 13's design): a breadcrumb,
// then the photo beside the text on a laptop, above it on a phone: category,
// name, price, description, the add-to-cart area and a short list of facts
// (delivery, payment).
//
// - A Server Component that renders props only: the page reads the
//   catalogue and passes translated text in, so this has no English built
//   in and its stories need no database.
// - The add-to-cart controls are a slot (`action`), filled by Step 25's
//   Client Component; the rest ships no JavaScript.
// - The photo is decorative (alt=""), as on the card: the name is the h1
//   right beside it, and we have no description of what the photo shows.
//   It loads first (`loading="eager"` and `fetchPriority="high"`; Next.js
//   16 deprecated `priority`): on a phone it's the largest thing on screen,
//   so it decides the page's LCP (Largest Contentful Paint).
// - Sold out: a badge by the price, the photo faded, no action.
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { photoServedAsIs } from "../product-image";
import { Price } from "./price";

/**
 * The photo-and-text grid under the breadcrumb, and the photo's box; shared
 * with ProductDetailSkeleton so nothing moves when the page arrives.
 */
export const productDetailClasses = {
  grid: "mt-5 grid gap-6 lg:mt-7 lg:grid-cols-2 lg:items-start lg:gap-16",
  photo: "relative aspect-square overflow-hidden rounded-xl",
};

export type Crumb = { label: string; href: string };

export type ProductDetailProps = {
  name: string;
  /** The category's name, shown above the product's; null when it has none. */
  categoryName: string | null;
  pricePaise: number;
  description: string | null;
  /** null until the shop adds a photo. */
  imageSrc: string | null;
  inStock: boolean;
  /** Links above the page, shop first; the product itself is added last. */
  crumbs: Crumb[];
  /** Short facts under the controls: [["Delivery", "Across Hubballi"]]. */
  facts: [term: string, value: string][];
  labels: { breadcrumb: string; soldOut: string };
  /** The add-to-cart controls, shown while the product is in stock. */
  action?: ReactNode;
  className?: string;
};

export function ProductDetail({
  name,
  categoryName,
  pricePaise,
  description,
  imageSrc,
  inStock,
  crumbs,
  facts,
  labels,
  action,
  className,
}: ProductDetailProps) {
  return (
    <div data-slot="product-detail" className={className}>
      <nav aria-label={labels.breadcrumb}>
        <ol className="flex flex-wrap gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {crumbs.map((crumb) => (
            <li key={crumb.href} className="flex gap-2">
              <Link
                href={crumb.href}
                className="underline-offset-4 hover:text-foreground hover:underline"
              >
                {crumb.label}
              </Link>
              <span aria-hidden>/</span>
            </li>
          ))}
          <li aria-current="page" className="text-foreground">
            {name}
          </li>
        </ol>
      </nav>

      <div className={productDetailClasses.grid}>
        <div className={cn(productDetailClasses.photo, "bg-muted")}>
          {imageSrc ? (
            <Image
              src={imageSrc}
              alt=""
              fill
              loading="eager"
              fetchPriority="high"
              sizes="(min-width: 1024px) 50vw, 100vw"
              unoptimized={photoServedAsIs(imageSrc)}
              className={cn(
                "object-cover",
                !inStock && "opacity-55 grayscale-70",
              )}
            />
          ) : (
            <span
              aria-hidden
              className="absolute inset-0 flex items-center justify-center px-6 text-center font-display text-display-lg text-muted-foreground italic"
            >
              {name}
            </span>
          )}
        </div>

        <div className="lg:pt-2">
          {categoryName && (
            <p className="text-sm text-muted-foreground">{categoryName}</p>
          )}
          <h1 className="mt-1.5 font-display text-display-md lg:mt-2.5 lg:text-display-xl">
            {name}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 lg:mt-4">
            <Price
              paise={pricePaise}
              size="md"
              className="lg:text-display-lg"
            />
            {!inStock && <Badge variant="outline">{labels.soldOut}</Badge>}
          </div>
          {description && (
            <p className="mt-4 max-w-prose text-md text-body lg:mt-6 lg:text-lg">
              {description}
            </p>
          )}
          {inStock && action && <div className="mt-6 lg:mt-8">{action}</div>}
          <dl className="mt-6 border-t border-border text-base lg:mt-8">
            {facts.map(([term, value]) => (
              <div
                key={term}
                className="flex justify-between gap-4 border-b border-border py-3"
              >
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="text-right">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

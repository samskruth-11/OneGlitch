// ProductCard: one product in the shop's grid (Step 13's design): a square
// photo, the name, a short detail ("6 pieces") and the price, with the add
// button floating on the photo.
//
// - A Server Component: it renders markup only. The add button is passed in
//   as `action` (Step 25's AddToCartButton, a Client Component), so the card
//   itself ships no JavaScript.
// - One link, on the name, stretched over the whole card with an ::after
//   layer, so the card is one tap target and screen readers hear one link
//   (not a photo link and a name link). The action sits above that layer.
//   The keyboard focus ring is drawn around the whole card.
// - The photo is decorative (alt=""): the name is right under it as text.
//   `sizes` matches the grid (2 columns on phones, 4 from `lg`), so the
//   browser downloads a photo no bigger than it shows. AVIF photos come
//   straight from Storage instead (photoServedAsIs: Vercel can't resize
//   them). Until a photo arrives, the tile's muted colour holds its place.
// - Out of stock: no add button, a "Sold out today" badge, the photo faded
//   and the text quieter. The link still works.
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { photoServedAsIs } from "../product-image";
import { Price } from "./price";

export type ProductCardProps = {
  name: string;
  /** Size or pack: "6 pieces", "500 g". */
  detail?: string;
  pricePaise: number;
  href: string;
  /** null until the shop adds a photo. */
  imageSrc: string | null;
  inStock: boolean;
  /** The add button, shown on the photo while the product is in stock. */
  action?: ReactNode;
  /**
   * True for the first cards on the page: their photos load straight away
   * instead of lazily. Not `fetchPriority="high"`: with four candidates,
   * which one is the page's largest paint depends on the screen.
   */
  priority?: boolean;
  /** The name's heading level: h3 under a shelf's h2, h2 under the page's h1. */
  titleAs?: "h2" | "h3";
  className?: string;
};

export function ProductCard({
  name,
  detail,
  pricePaise,
  href,
  imageSrc,
  inStock,
  action,
  priority,
  titleAs: Title = "h3",
  className,
}: ProductCardProps) {
  return (
    <article
      data-slot="product-card"
      className={cn(
        "relative flex flex-col gap-2.5 rounded-md",
        // The focus ring of the stretched link, around the whole card.
        "has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-ring",
        className,
      )}
    >
      <div className={cn(!inStock && "text-muted-foreground")}>
        <Title className="text-base leading-snug font-medium">
          <Link
            href={href}
            className="after:absolute after:inset-0 after:rounded-md focus-visible:outline-none"
          >
            {name}
          </Link>
        </Title>
        {detail && (
          <p className="mt-0.5 text-sm text-muted-foreground">{detail}</p>
        )}
        <Price paise={pricePaise} className="mt-1.5 block leading-none" />
      </div>
      {/* Shown first, but after the text in the page: Tab and screen readers
          meet the product's name before its add button. */}
      <div className="relative order-first aspect-square overflow-hidden rounded-md bg-muted">
        {imageSrc ? (
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(min-width: 1024px) 25vw, 50vw"
            unoptimized={photoServedAsIs(imageSrc)}
            // Next.js 16 deprecated `priority`; eager loading is what we want.
            loading={priority ? "eager" : undefined}
            className={cn(
              "object-cover",
              !inStock && "opacity-55 grayscale-70",
            )}
          />
        ) : (
          <span
            aria-hidden
            className="absolute inset-0 flex items-center justify-center px-4 text-center font-display text-display-xs text-muted-foreground italic"
          >
            {name}
          </span>
        )}
        {inStock ? (
          action && (
            <div className="absolute right-2 bottom-2 z-10">{action}</div>
          )
        ) : (
          <Badge variant="surface" className="absolute top-2 left-2">
            Sold out today
          </Badge>
        )}
      </div>
    </article>
  );
}

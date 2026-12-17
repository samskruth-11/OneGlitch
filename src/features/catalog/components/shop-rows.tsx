// ShopRows: the landing page's "Shops open now": one wide row per shop,
// its name in the display serif, its city and what it sells, and three of
// its product photos. Props only, so it has a story and a test; the page's
// ShopShowcase reads the shops and builds each row.
//
// - One link per row, on the name, stretched over the row with ::after
//   (ProductCard's pattern): the whole row is clickable, a screen reader
//   hears one link per shop, and the focus ring goes round the row. "Open
//   Kesari Oven" and the photos are decoration (aria-hidden, alt="").
// - Hover answers the pointer: the name underlines and the photos lean in
//   a little (3%), within the token durations; nothing moves on its own.
// - Stacked on phones (words, then photos); words 2/5 and photos 3/5 from
//   768px. ShopRowsSkeleton keeps the same rows while loading.
import Image from "next/image";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { photoServedAsIs } from "../product-image";

export type ShopRow = {
  name: string;
  city: string;
  /** What it sells: "Breads, Cakes, Biscuits". */
  description: string;
  href: string;
  /** "Open Kesari Oven", in the page's language. */
  openLabel: string;
  /** Up to three photo URLs. */
  photos: string[];
};

const rowClasses =
  // The first row's top rule is ink, the rest hairlines (first-of-type: the
  // skeleton's first child is its hidden label, not a row).
  "relative grid gap-6 border-t py-8 first-of-type:border-foreground md:grid-cols-5 md:items-center md:gap-12";
const photoClasses =
  "relative aspect-square overflow-hidden rounded-md bg-muted";

export function ShopRows({
  shops,
  className,
}: {
  shops: ShopRow[];
  className?: string;
}) {
  return (
    <ul role="list" className={cn("border-b", className)}>
      {shops.map((shop) => (
        <li
          key={shop.href}
          className={cn(
            rowClasses,
            "group has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-ring",
          )}
        >
          <div className="md:col-span-2">
            <h3 className="font-display text-display-md sm:text-display-lg">
              <Link
                href={shop.href}
                className="decoration-1 underline-offset-6 group-hover:underline after:absolute after:inset-0 focus-visible:outline-none"
              >
                {shop.name}
              </Link>
            </h3>
            <p className="pt-2 text-base text-muted-foreground">{shop.city}</p>
            {shop.description && (
              <p className="pt-3 text-md text-body">{shop.description}</p>
            )}
            <p
              aria-hidden
              className="pt-4 text-base font-medium underline underline-offset-4"
            >
              {shop.openLabel}
            </p>
          </div>
          <div aria-hidden className="grid grid-cols-3 gap-3 md:col-span-3">
            {shop.photos.map((src) => (
              <div key={src} className={photoClasses}>
                <Image
                  src={src}
                  alt=""
                  fill
                  sizes="(min-width: 768px) 20vw, 33vw"
                  unoptimized={photoServedAsIs(src)}
                  className="object-cover transition-transform duration-(--duration-slow) ease-standard group-hover:scale-103"
                />
              </div>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Three rows of grey shapes on the same grid, announced once as loading. */
export function ShopRowsSkeleton({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <div role="status" className={cn("border-b", className)}>
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((row) => (
        <div key={row} aria-hidden className={rowClasses}>
          <div className="md:col-span-2">
            <Skeleton className="h-lh w-48 text-display-lg" />
            <Skeleton className="mt-2 h-lh w-24 text-base" />
            <Skeleton className="mt-3 h-lh w-40 text-md" />
          </div>
          <div className="grid grid-cols-3 gap-3 md:col-span-3">
            {[0, 1, 2].map((photo) => (
              <Skeleton key={photo} className={photoClasses} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

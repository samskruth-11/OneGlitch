// ProductQuickView: a product in a pop-up over the grid (Step 24's quick
// view). The essentials of the product page: photo, category, name, price,
// description, the add-to-cart slot (Step 25), and a link to the full page.
//
// - Props only, text passed in translated; rendered on the server inside
//   QuickViewDialog (the client part that opens and closes it).
// - The name is the dialog's title (its accessible name); the description,
//   when there is one, is the dialog's description.
// - "See full details" is a plain <a>, a full page load, on purpose: the
//   URL is already the product's, and a client-side navigation to it would
//   be intercepted again and keep the pop-up.
// - Phones: one column, with room above the photo for the dialog's ×.
//   From 640px: photo left, text right.
import type { ReactNode } from "react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { photoServedAsIs } from "../product-image";
import { Price } from "./price";

export type ProductQuickViewProps = {
  name: string;
  categoryName: string | null;
  pricePaise: number;
  description: string | null;
  imageSrc: string | null;
  inStock: boolean;
  /** The product page's URL, for "See full details". */
  href: string;
  labels: { soldOut: string; details: string };
  /** The add-to-cart controls, shown while the product is in stock. */
  action?: ReactNode;
};

export function ProductQuickView({
  name,
  categoryName,
  pricePaise,
  description,
  imageSrc,
  inStock,
  href,
  labels,
  action,
}: ProductQuickViewProps) {
  return (
    <div
      data-slot="product-quick-view"
      className="grid gap-5 pt-8 sm:grid-cols-2 sm:gap-6 sm:pt-0"
    >
      <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
        {imageSrc && (
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(min-width: 640px) 360px, 100vw"
            unoptimized={photoServedAsIs(imageSrc)}
            className={cn(
              "object-cover",
              !inStock && "opacity-55 grayscale-70",
            )}
          />
        )}
      </div>
      <div className="flex flex-col sm:pr-8">
        {categoryName && (
          <p className="text-sm text-muted-foreground">{categoryName}</p>
        )}
        <DialogTitle className="mt-1">{name}</DialogTitle>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Price paise={pricePaise} size="md" />
          {!inStock && <Badge variant="outline">{labels.soldOut}</Badge>}
        </div>
        {description ? (
          <DialogDescription className="mt-3 text-md text-body">
            {description}
          </DialogDescription>
        ) : null}
        <div className="mt-6 flex flex-col gap-2 sm:mt-auto sm:pt-6">
          {inStock && action}
          <a href={href} className={buttonVariants({ variant: "outline" })}>
            {labels.details}
          </a>
        </div>
      </div>
    </div>
  );
}

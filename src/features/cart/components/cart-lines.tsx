// CartLines: the cart sheet's list and subtotal, from cartView (today's
// names, prices and stock). Rendered inside CartSheet, a Client Component,
// because the stepper changes the store; it needs no "use client" itself.
//
// - Available: photo, name, unit price, stepper, line total.
// - Sold out today: kept (it may be back), with a note and a Remove button;
//   no stepper, not in the subtotal.
// - No longer sold: only "An item this shop no longer sells", and Remove.
// - Names aren't links: a link inside the open sheet would navigate under
//   it; the product is one tap away on the page anyway.
// The subtotal is for display; the server prices the order (Step 27).
import Image from "next/image";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { Price } from "@/features/catalog/components/price";
import { photoServedAsIs } from "@/features/catalog/product-image";
import type { CartView, CartViewLine } from "../cart-view";
import { QuantityStepper } from "./quantity-stepper";

type CartLinesProps = {
  view: CartView;
  onQuantity: (slug: string, quantity: number) => void;
};

export function CartLines({ view, onQuantity }: CartLinesProps) {
  return (
    <>
      <ul role="list" aria-label="Items in your cart" className="divide-y">
        {view.lines.map((line) => (
          <li key={line.slug} className="flex gap-3 py-4">
            <CartLineRow line={line} onQuantity={onQuantity} />
          </li>
        ))}
      </ul>
      <div className="mt-auto border-t pt-4">
        <div className="flex items-baseline justify-between">
          <span className="text-base font-medium">Subtotal</span>
          <Price paise={view.subtotalPaise} size="md" />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Pay at checkout, by UPI or card.
        </p>
      </div>
    </>
  );
}

function CartLineRow({
  line,
  onQuantity,
}: {
  line: CartViewLine;
  onQuantity: CartLinesProps["onQuantity"];
}) {
  if (line.status === "unavailable") {
    return (
      <>
        <div className="size-14 shrink-0 rounded-md bg-muted" />
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            An item this shop no longer sells
          </p>
          <RemoveButton
            label="Remove the item this shop no longer sells"
            onRemove={() => onQuantity(line.slug, 0)}
          />
        </div>
      </>
    );
  }

  const { product } = line;
  return (
    <>
      <div className="relative size-14 shrink-0 overflow-hidden rounded-md bg-muted">
        {product.imageSrc && (
          <Image
            src={product.imageSrc}
            alt=""
            fill
            sizes="56px"
            // AVIF straight from Storage: the same download as the card's.
            unoptimized={photoServedAsIs(product.imageSrc)}
            // Faded like a sold-out product card.
            className={cn(
              "object-cover",
              line.status === "soldOut" && "opacity-55 grayscale-70",
            )}
          />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="min-w-0 text-base font-medium">{product.name}</p>
          {line.status === "available" && (
            <Price paise={line.totalPaise} className="shrink-0" />
          )}
        </div>
        {line.status === "available" ? (
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">
              <Price paise={product.pricePaise} className="font-sans text-sm" />{" "}
              each
            </span>
            <QuantityStepper
              value={line.quantity}
              onChange={(next) => onQuantity(line.slug, next)}
              itemName={product.name}
            />
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Sold out today</p>
            <RemoveButton
              label={`Remove ${product.name}`}
              onRemove={() => onQuantity(line.slug, 0)}
            />
          </div>
        )}
      </div>
    </>
  );
}

function RemoveButton({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} onClick={onRemove}>
      <Trash2 aria-hidden />
    </Button>
  );
}

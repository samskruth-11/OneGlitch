"use client";

// CartSheet: the cart, as a panel that slides in from the right over the
// shop page (SPEC §5: the cart is a sheet on every shop page, not its own
// page). The header's CartButton opens it.
//
// The button's count comes from the cart store (saved in the browser, so
// it appears right after hydration). After each add the badge bumps, and a
// visually hidden live region says the new count, so screen-reader users
// get the same news (DECISIONS 2026-12-09). The region is always in the
// page, outside the sheet, because a live region only announces changes
// made after it exists.
//
// The lines come from the store (what and how many) and `products`, the
// shop's current catalogue built on the server (toCartProducts), joined by
// cartView: names, prices and stock are always today's (DECISIONS
// 2026-12-09). "Go to checkout" shows when something can be ordered; it's
// a link (built on the server, with the language prefix) that also closes
// the sheet: the header stays mounted across pages, so an open sheet would
// otherwise cover the checkout.
//
// Open/close, the focus trap, Escape and returning focus to the button all
// come from Sheet (Radix Dialog; see sheet.tsx).
import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useMemo, useState } from "react";
import { useCartStore } from "../cart-store";
import { cartView, type CartProduct } from "../cart-view";
import {
  useAdoptLegacyCart,
  useCartCount,
  useCartFeedback,
  useCartLines,
} from "../use-cart";
import { CartButton } from "./cart-button";
import { CartLines } from "./cart-lines";

type CartSheetProps = {
  /** The shop's name, used in the empty cart's message. */
  shopName: string;
  /** The shop's slug: which cart in the store this is. */
  shopSlug: string;
  /** The shop's products today, for names, prices and stock. */
  products: readonly CartProduct[];
  /** This shop's checkout page, e.g. "/store/kesari-oven/checkout". */
  checkoutHref: string;
  /** Open from the start (stories, so axe checks the open sheet). */
  defaultOpen?: boolean;
};

export function CartSheet({
  shopName,
  shopSlug,
  products,
  checkoutHref,
  defaultOpen,
}: CartSheetProps) {
  const count = useCartCount(shopSlug);
  const { bumps, message } = useCartFeedback(shopSlug);
  const lines = useCartLines(shopSlug);
  useAdoptLegacyCart(shopSlug, products);
  const view = useMemo(() => cartView(lines, products), [lines, products]);
  // Controlled, so the checkout link can close the sheet. (SheetClose would
  // put its type="button" on the <a>, which isn't valid on a link.)
  const [open, setOpen] = useState(defaultOpen ?? false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <p role="status" className="sr-only">
        {message}
      </p>
      <SheetTrigger asChild>
        <CartButton count={count} bump={bumps} />
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Your cart</SheetTitle>
          <SheetDescription>Delivery only, from {shopName}.</SheetDescription>
        </SheetHeader>
        {view.lines.length > 0 ? (
          <>
            <CartLines
              view={view}
              onQuantity={(productId, quantity) =>
                useCartStore
                  .getState()
                  .setQuantity(shopSlug, productId, quantity)
              }
            />
            {view.orderableCount > 0 && (
              <Button asChild size="lg" className="mt-4 w-full">
                <Link href={checkoutHref} onClick={() => setOpen(false)}>
                  Go to checkout
                </Link>
              </Button>
            )}
          </>
        ) : (
          <EmptyState
            titleAs="h3"
            icon={<ShoppingBag />}
            title="Your cart is empty"
            description={`Add something from ${shopName} and it will show up here.`}
            action={
              <SheetClose asChild>
                <Button variant="outline">Browse products</Button>
              </SheetClose>
            }
            className="my-auto"
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

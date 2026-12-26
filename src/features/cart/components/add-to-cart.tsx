"use client";

// AddToCart: "Add" until the product is in this shop's cart, then the
// quantity stepper (− 2 +) in the same place (DECISIONS 2026-12-09). Two
// looks: `card`, a small round + over the card's photo (36px drawn, a 44px
// target; 44px drawn looked too big, 11 Dec 2026) that becomes a compact
// stepper of the same height; `page`, a full "Add to cart" button for the
// product page and the quick view.
//
// Focus: pressing Add swaps the button for the stepper, and pressing − at 1
// swaps it back. The pressed button leaves the page, which would drop a
// keyboard user's focus to <body>; so after a swap *this control caused*,
// focus moves to the stepper's + (after Add) or to Add (after removing).
// A change from elsewhere (the cart sheet, another tab) swaps the control
// without taking focus.
//
// Hydration: on the server and during hydration the store reads as empty,
// so every product renders "Add"; a product already in the saved cart
// switches to its stepper right after.
import { Plus } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useCartStore } from "../cart-store";
import { useCartQuantity } from "../use-cart";
import { QuantityStepper } from "./quantity-stepper";

type AddToCartProps = {
  /** The shop's slug: which cart. */
  shop: string;
  /** The product's database id: what the cart holds (never its slug). */
  productId: string;
  /** The product's name, for the buttons' labels. */
  name: string;
  appearance?: "card" | "page";
  className?: string;
};

export function AddToCart({
  shop,
  productId,
  name,
  appearance = "card",
  className,
}: AddToCartProps) {
  const quantity = useCartQuantity(shop, productId);
  const root = useRef<HTMLDivElement>(null);
  // Set by this control's own presses; read once after the next render.
  const focusNext = useRef<"more" | "add" | null>(null);

  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    const selector =
      target === "more" ? '[data-step="more"]' : "[data-add-to-cart]";
    root.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [quantity]);

  const add = () => {
    focusNext.current = "more";
    useCartStore.getState().add(shop, productId);
  };
  const change = (next: number) => {
    if (next === 0) focusNext.current = "add";
    useCartStore.getState().setQuantity(shop, productId, next);
  };

  const card = appearance === "card";
  return (
    <div ref={root} className={cn(!card && "w-full", className)}>
      {quantity > 0 ? (
        <QuantityStepper
          value={quantity}
          onChange={change}
          itemName={name}
          size={card ? "sm" : "md"}
          className={cn(card ? "shadow-float" : "w-full justify-between")}
        />
      ) : card ? (
        <Button
          data-add-to-cart
          variant="floating"
          size="icon-sm"
          aria-label={`Add ${name} to cart`}
          onClick={add}
        >
          <Plus aria-hidden />
        </Button>
      ) : (
        <Button data-add-to-cart size="lg" className="w-full" onClick={add}>
          <Plus aria-hidden />
          Add to cart
        </Button>
      )}
    </div>
  );
}

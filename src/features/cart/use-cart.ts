"use client";

// Hooks for reading one shop's cart in Client Components. Each selects one
// number, so a component re-renders only when that number changes.
import { useEffect, useState } from "react";
import { itemCount, linesOf, quantityOf } from "./cart";
import { itemsLabel } from "./cart-count";
import { useCartStore } from "./cart-store";

/** Items in this shop's cart (0 on the server and while hydrating). */
export function useCartCount(shop: string): number {
  return useCartStore((state) => itemCount(state.carts, shop));
}

/**
 * This shop's lines. linesOf returns the stored array itself (or one shared
 * empty array), so the selected value only changes when the lines do.
 */
export function useCartLines(shop: string) {
  return useCartStore((state) => linesOf(state.carts, shop));
}

/** How many of one product (by id) are in this shop's cart. */
export function useCartQuantity(shop: string, productId: string): number {
  return useCartStore((state) => quantityOf(state.carts, shop, productId));
}

/**
 * Turns a cart saved by slug (before 24 Dec 2026) into product ids once
 * the shop's products are known (legacy-cart.ts). Runs wherever the cart
 * is shown with today's products: the cart sheet and the checkout. Waits
 * for a non-empty list, so a page without its catalogue can't drop lines.
 */
export function useAdoptLegacyCart(
  shop: string,
  products: readonly { id: string; slug: string }[],
) {
  const waiting = useCartStore((state) => Boolean(state.legacy[shop]));
  useEffect(() => {
    if (waiting && products.length > 0) {
      useCartStore.getState().adoptLegacy(shop, products);
    }
  }, [waiting, shop, products]);
}

/**
 * Feedback for changes to this shop's cart, for the header (DECISIONS
 * 2026-12-09): `bumps` goes up when a new product goes in (the badge replays
 * its bump), and `message` is what a screen reader hears when the number of
 * items changes ("3 items in your cart"). One more of a product already in
 * the cart changes neither: the stepper shows and announces its own number.
 * It listens to the store's changes rather than the count, so the saved cart
 * appearing after hydration doesn't count as an add.
 */
export function useCartFeedback(shop: string) {
  const [feedback, setFeedback] = useState({ bumps: 0, message: "" });

  useEffect(
    () =>
      useCartStore.subscribe((state, previous) => {
        const now = itemCount(state.carts, shop);
        const before = itemCount(previous.carts, shop);
        if (now === before) return;
        setFeedback((current) => ({
          bumps: now > before ? current.bumps + 1 : current.bumps,
          message:
            now === 0
              ? "Your cart is empty"
              : `${itemsLabel(now)} in your cart`,
        }));
      }),
    [shop],
  );

  return feedback;
}

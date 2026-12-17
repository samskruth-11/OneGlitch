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

/** How many of one product are in this shop's cart. */
export function useCartQuantity(shop: string, slug: string): number {
  return useCartStore((state) => quantityOf(state.carts, shop, slug));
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

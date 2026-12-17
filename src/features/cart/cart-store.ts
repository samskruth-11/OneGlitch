// The cart store: every shop's cart, kept in the browser (Zustand with
// `persist`, saved in localStorage as "thela-cart"). Client-only: import it
// from Client Components. The rules live in cart.ts; this file only holds
// the state and saves it.
//
// How it loads, in order:
// 1. On the server and during hydration, components read the store's
//    starting state (no carts): Zustand's hook gives React that as the
//    server snapshot (`getInitialState`), so the server HTML and the
//    browser's first render match and there's no hydration error.
// 2. In the browser, `persist` reads localStorage when this module loads;
//    `merge` keeps only well-formed lines (parseSavedCarts), since the saved
//    data is untrusted. Right after hydration, components re-render with
//    the saved cart (the badge's number appears).
// 3. Each change is written back to localStorage. Another tab's change
//    arrives as a `storage` event, which reloads the saved cart here, so two
//    open tabs show the same cart.
// What can go wrong: localStorage can be unavailable (blocked, full); the
// cart then still works for this visit, it just isn't saved. `persist`
// alone doesn't give that: it writes after every change and lets a failed
// write out of the action, so "Add" threw, and clear() after a payment
// threw before the "Payment successful" screen.
// quietStorage swallows the failed write; the change in memory stands.
import { create } from "zustand";
import {
  createJSONStorage,
  persist,
  type StateStorage,
} from "zustand/middleware";
import {
  addOne,
  type CartLine,
  type Carts,
  clearCart,
  removePurchased,
  setQuantity,
} from "./cart";
import { parseSavedCarts } from "./saved-cart";

export const CART_STORAGE_KEY = "thela-cart";

type CartState = {
  carts: Carts;
  /** One more of a product (Add, and the stepper's +). */
  add: (shop: string, slug: string) => void;
  /** A product's new quantity (the stepper); 0 removes it. */
  setQuantity: (shop: string, slug: string, quantity: number) => void;
  /** Empty this shop's cart (its order is paid). */
  clear: (shop: string) => void;
  /** Take a paid order's lines out; what was added since stays. */
  removePurchased: (shop: string, purchased: readonly CartLine[]) => void;
};

/**
 * localStorage whose writes never throw. Reading `localStorage` itself
 * still throws where there is none (on the server, or blocked): persist
 * then does without storage, as it did before.
 */
function quietStorage(): StateStorage {
  const storage = localStorage;
  return {
    getItem: (name) => storage.getItem(name),
    setItem: (name, value) => {
      try {
        storage.setItem(name, value);
      } catch {
        // Full, or writes refused: the cart lives in memory for this visit.
      }
    },
    removeItem: (name) => {
      try {
        storage.removeItem(name);
      } catch {
        // As above.
      }
    },
  };
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      carts: {},
      add: (shop, slug) =>
        set((state) => ({ carts: addOne(state.carts, shop, slug) })),
      setQuantity: (shop, slug, quantity) =>
        set((state) => ({
          carts: setQuantity(state.carts, shop, slug, quantity),
        })),
      clear: (shop) =>
        set((state) => ({ carts: clearCart(state.carts, shop) })),
      removePurchased: (shop, purchased) =>
        set((state) => ({
          carts: removePurchased(state.carts, shop, purchased),
        })),
    }),
    {
      name: CART_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(quietStorage),
      // Only the data is saved, never the functions.
      partialize: (state) => ({ carts: state.carts }),
      merge: (saved, current) => ({
        ...current,
        carts: parseSavedCarts(saved),
      }),
    },
  ),
);

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === CART_STORAGE_KEY) void useCartStore.persist.rehydrate();
  });
}

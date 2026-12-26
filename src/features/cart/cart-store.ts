// The cart store: every shop's cart, kept in the browser (Zustand with
// `persist`, saved in localStorage as "thela-cart:v2"). Client-only: import
// it from Client Components. The rules live in cart.ts; this file only
// holds the state and saves it.
//
// The key changed on 24 Dec 2026, with the lines (by product id). A tab
// opened before then runs the old code, which reads "thela-cart", can't
// read the new cart, and would overwrite it if it shared the key. Under a
// new key the old code can't touch it; whatever the old code saves under
// "thela-cart" is merged in (absorbOldCart: lines added, the larger
// quantity kept, never replaced) and that key is removed, now and each
// time an old tab writes it again.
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
import { adoptLegacyLines, mergeSavedCarts } from "./legacy-cart";
import { type LegacyCarts, parseSavedCarts } from "./saved-cart";

export const CART_STORAGE_KEY = "thela-cart:v2";
/** Where carts were saved before 24 Dec 2026 (and old tabs still save). */
export const OLD_CART_STORAGE_KEY = "thela-cart";

type CartState = {
  carts: Carts;
  /** Lines saved before carts held product ids, until adoptLegacy runs. */
  legacy: LegacyCarts;
  /** One more of a product (Add, and the stepper's +). */
  add: (shop: string, productId: string) => void;
  /** A product's new quantity (the stepper); 0 removes it. */
  setQuantity: (shop: string, productId: string, quantity: number) => void;
  /** Empty this shop's cart (its order is paid). */
  clear: (shop: string) => void;
  /** Take a paid order's lines out; what was added since stays. */
  removePurchased: (shop: string, purchased: readonly CartLine[]) => void;
  /** Turn this shop's old slug lines into id lines (legacy-cart.ts). */
  adoptLegacy: (
    shop: string,
    products: readonly { id: string; slug: string }[],
  ) => void;
};

/**
 * localStorage whose writes never throw. Where there is none this throws
 * (on the server, by the check below; in a browser that blocks storage, by
 * reading `localStorage`): persist then does without storage, and leaves
 * the store without its `persist` API (the last lines of this file check
 * for it).
 */
function quietStorage(): StateStorage {
  // The server has no browser storage. The name alone no longer says so:
  // on Node 26 `localStorage` exists there too, reads as undefined and
  // prints a warning in every server process (older versions threw). So
  // ask for the browser first.
  if (typeof window === "undefined") {
    throw new Error("No browser storage on the server");
  }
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
      legacy: {},
      add: (shop, productId) =>
        set((state) => ({ carts: addOne(state.carts, shop, productId) })),
      setQuantity: (shop, productId, quantity) =>
        set((state) => ({
          carts: setQuantity(state.carts, shop, productId, quantity),
        })),
      clear: (shop) =>
        set((state) => ({ carts: clearCart(state.carts, shop) })),
      removePurchased: (shop, purchased) =>
        set((state) => ({
          carts: removePurchased(state.carts, shop, purchased),
        })),
      adoptLegacy: (shop, products) =>
        set((state) =>
          state.legacy[shop] ? adoptLegacyLines(state, shop, products) : state,
        ),
    }),
    {
      name: CART_STORAGE_KEY,
      // 2: lines by product id. Anything older comes in through
      // absorbOldCart; parseSavedCarts still sets slug lines aside as
      // `legacy` for adoptLegacy, whatever their version.
      version: 2,
      migrate: (saved) => saved,
      storage: createJSONStorage(quietStorage),
      // Only the data is saved, never the functions.
      partialize: (state) => ({ carts: state.carts, legacy: state.legacy }),
      merge: (saved, current) => ({ ...current, ...parseSavedCarts(saved) }),
    },
  ),
);

/**
 * Merges a cart saved under the old key (by a tab running the old code)
 * into this one, then removes that key. Merge, never replace: lines are
 * added and the larger quantity kept (legacy-cart.ts).
 */
export function absorbOldCart(given?: Storage) {
  let storage: Storage;
  let text: string | null;
  try {
    // Reading `localStorage` is inside the try too: where storage is
    // blocked, the property itself throws.
    storage = given ?? localStorage;
    text = storage.getItem(OLD_CART_STORAGE_KEY);
  } catch {
    return;
  }
  if (text === null) return;
  let saved: unknown = null;
  try {
    saved = (JSON.parse(text) as { state?: unknown } | null)?.state;
  } catch {
    // Not what the old code writes: nothing to merge, the key still goes.
  }
  useCartStore.setState((state) =>
    mergeSavedCarts(state, parseSavedCarts(saved)),
  );
  try {
    storage.removeItem(OLD_CART_STORAGE_KEY);
  } catch {
    // Writes refused: it's merged again next time, which changes nothing.
  }
}

// Once, when a page first loads this file: take in a cart saved by the old
// code, and follow other tabs (a "storage" event is another tab's write).
//
// `persist` is missing where the browser refuses storage: Zustand's persist
// couldn't get `localStorage` (quietStorage threw), so it set nothing up
// and never attached itself to the store, whatever its type says. Nothing
// is saved there, so there is no old cart to take in and no other tab to
// follow; the cart lives in memory for this visit. This check is what lets
// the file load at all in such a browser: every shop page and the checkout
// import it, and a throw here took the whole page down with it.
const saving = useCartStore.persist as typeof useCartStore.persist | undefined;
if (typeof window !== "undefined" && saving) {
  if (saving.hasHydrated()) absorbOldCart();
  else saving.onFinishHydration(() => absorbOldCart());
  window.addEventListener("storage", (event) => {
    if (event.key === CART_STORAGE_KEY) void saving.rehydrate();
    if (event.key === OLD_CART_STORAGE_KEY) absorbOldCart();
  });
}

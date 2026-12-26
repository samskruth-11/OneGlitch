import { afterEach, describe, expect, it, vi } from "vitest";
import { itemCount, linesOf } from "./cart";
import {
  absorbOldCart,
  CART_STORAGE_KEY,
  OLD_CART_STORAGE_KEY,
  useCartStore,
} from "./cart-store";

const PAV = "11111111-1111-4111-8111-111111111111";
const BREAD = "22222222-2222-4222-8222-222222222222";
const RUSK = "44444444-4444-4444-8444-444444444444";

const saved = () =>
  JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "null") as unknown;

afterEach(() => {
  useCartStore.setState({ carts: {}, legacy: {} });
  localStorage.clear();
});

describe("useCartStore", () => {
  it("adds and changes lines through the cart's rules", () => {
    const { add, setQuantity } = useCartStore.getState();
    add("kesari-oven", PAV);
    add("kesari-oven", PAV);
    setQuantity("kesari-oven", BREAD, 3);
    expect(itemCount(useCartStore.getState().carts, "kesari-oven")).toBe(2);
    setQuantity("kesari-oven", PAV, 0);
    expect(linesOf(useCartStore.getState().carts, "kesari-oven")).toEqual([
      { productId: BREAD, quantity: 3 },
    ]);
  });

  it("saves only the carts, under its key, as version 2", () => {
    useCartStore.getState().add("kesari-oven", PAV);
    expect(saved()).toEqual({
      state: {
        carts: { "kesari-oven": [{ productId: PAV, quantity: 1 }] },
        legacy: {},
      },
      version: 2,
    });
  });

  it("loads a saved cart, dropping lines that aren't valid", async () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        state: {
          carts: {
            "kesari-oven": [
              { productId: PAV, quantity: 2 },
              { productId: BREAD, quantity: 999 },
            ],
          },
          legacy: {},
        },
        version: 2,
      }),
    );
    await useCartStore.persist.rehydrate();
    expect(useCartStore.getState().carts).toEqual({
      "kesari-oven": [{ productId: PAV, quantity: 2 }],
    });
  });

  // A cart saved by the app before 24 Dec 2026 holds slugs (version 1,
  // under the old key). It must still load, and become the same products
  // by id once the shop's products are known: never crash, never order
  // something else.
  it("loads a version-1 cart and adopts it once the products are known", () => {
    localStorage.setItem(
      OLD_CART_STORAGE_KEY,
      JSON.stringify({
        state: {
          carts: {
            "kesari-oven": [
              { slug: "ladi-pav", quantity: 2 },
              { slug: "plum-cake", quantity: 1 },
            ],
          },
        },
        version: 1,
      }),
    );
    absorbOldCart();
    expect(localStorage.getItem(OLD_CART_STORAGE_KEY)).toBeNull();
    expect(useCartStore.getState().carts).toEqual({});
    expect(useCartStore.getState().legacy).toEqual({
      "kesari-oven": [
        { slug: "ladi-pav", quantity: 2 },
        { slug: "plum-cake", quantity: 1 },
      ],
    });

    useCartStore.getState().adoptLegacy("kesari-oven", [
      { id: PAV, slug: "ladi-pav" },
      { id: BREAD, slug: "milk-bread" },
    ]);
    expect(useCartStore.getState().carts).toEqual({
      "kesari-oven": [{ productId: PAV, quantity: 2 }],
    });
    expect(useCartStore.getState().legacy).toEqual({});
    expect(saved()).toMatchObject({ version: 2, state: { legacy: {} } });
  });

  // The review's case: a tab opened before the change runs the old code
  // and saves the old key. It used to share the key with the new cart and
  // overwrite it; now its cart is merged in, never in place of this one.
  it("merges what an old tab saves, without replacing the cart", async () => {
    useCartStore.getState().add("kesari-oven", PAV);
    useCartStore.getState().add("kesari-oven", PAV);
    useCartStore.getState().add("kesari-oven", BREAD);
    const oldTab = JSON.stringify({
      state: { carts: { "kesari-oven": [{ slug: "rava-rusk", quantity: 1 }] } },
      version: 1,
    });
    localStorage.setItem(OLD_CART_STORAGE_KEY, oldTab);

    window.dispatchEvent(
      new StorageEvent("storage", { key: OLD_CART_STORAGE_KEY }),
    );

    expect(useCartStore.getState().carts["kesari-oven"]).toEqual([
      { productId: PAV, quantity: 2 },
      { productId: BREAD, quantity: 1 },
    ]);
    expect(useCartStore.getState().legacy).toEqual({
      "kesari-oven": [{ slug: "rava-rusk", quantity: 1 }],
    });
    expect(localStorage.getItem(OLD_CART_STORAGE_KEY)).toBeNull();
    // The new cart, in its own key, was never touched by the old one.
    expect(saved()).toMatchObject({
      state: {
        carts: {
          "kesari-oven": [
            { productId: PAV, quantity: 2 },
            { productId: BREAD, quantity: 1 },
          ],
        },
      },
    });

    // The old tab saves its (same) cart again: nothing doubles.
    localStorage.setItem(OLD_CART_STORAGE_KEY, oldTab);
    absorbOldCart();
    expect(useCartStore.getState().legacy).toEqual({
      "kesari-oven": [{ slug: "rava-rusk", quantity: 1 }],
    });
  });

  it("drops an old key it can't read, keeping the cart", () => {
    useCartStore.getState().add("kesari-oven", PAV);
    localStorage.setItem(OLD_CART_STORAGE_KEY, "not json");
    absorbOldCart();
    expect(localStorage.getItem(OLD_CART_STORAGE_KEY)).toBeNull();
    expect(itemCount(useCartStore.getState().carts, "kesari-oven")).toBe(1);
  });

  it("starts empty for the server and hydration, whatever is saved", () => {
    useCartStore.getState().add("kesari-oven", PAV);
    expect(useCartStore.getInitialState().carts).toEqual({});
  });

  it("reloads when another tab changes the saved cart", async () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        state: {
          carts: { "kesari-oven": [{ productId: RUSK, quantity: 4 }] },
          legacy: {},
        },
        version: 2,
      }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: CART_STORAGE_KEY }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(linesOf(useCartStore.getState().carts, "kesari-oven")).toEqual([
      { productId: RUSK, quantity: 4 },
    ]);
  });

  // Zustand's persist writes after every change
  // and lets a storage error out of the action. With storage full, a tap on
  // "Add" threw, and so did clear() right after a payment: the lines of
  // code after it (new checkout key, the "Payment successful" screen) never
  // ran, though the money had been taken.
  it("still changes the cart when it can't be saved (storage full)", () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
    try {
      const { add, clear } = useCartStore.getState();
      expect(() => add("kesari-oven", PAV)).not.toThrow();
      expect(itemCount(useCartStore.getState().carts, "kesari-oven")).toBe(1);
      expect(() => clear("kesari-oven")).not.toThrow();
      expect(itemCount(useCartStore.getState().carts, "kesari-oven")).toBe(0);
    } finally {
      setItem.mockRestore();
    }
  });
});

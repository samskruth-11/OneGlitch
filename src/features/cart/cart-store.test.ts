import { afterEach, describe, expect, it, vi } from "vitest";
import { itemCount, linesOf } from "./cart";
import { CART_STORAGE_KEY, useCartStore } from "./cart-store";

const saved = () =>
  JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "null") as unknown;

afterEach(() => {
  useCartStore.setState({ carts: {} });
  localStorage.clear();
});

describe("useCartStore", () => {
  it("adds and changes lines through the cart's rules", () => {
    const { add, setQuantity } = useCartStore.getState();
    add("kesari-oven", "ladi-pav");
    add("kesari-oven", "ladi-pav");
    setQuantity("kesari-oven", "milk-bread", 3);
    expect(itemCount(useCartStore.getState().carts, "kesari-oven")).toBe(2);
    setQuantity("kesari-oven", "ladi-pav", 0);
    expect(linesOf(useCartStore.getState().carts, "kesari-oven")).toEqual([
      { slug: "milk-bread", quantity: 3 },
    ]);
  });

  it("saves only the carts, under its key", () => {
    useCartStore.getState().add("kesari-oven", "ladi-pav");
    expect(saved()).toEqual({
      state: { carts: { "kesari-oven": [{ slug: "ladi-pav", quantity: 1 }] } },
      version: 1,
    });
  });

  it("loads a saved cart, dropping lines that aren't valid", async () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        state: {
          carts: {
            "kesari-oven": [
              { slug: "ladi-pav", quantity: 2 },
              { slug: "milk-bread", quantity: 999 },
            ],
          },
        },
        version: 1,
      }),
    );
    await useCartStore.persist.rehydrate();
    expect(useCartStore.getState().carts).toEqual({
      "kesari-oven": [{ slug: "ladi-pav", quantity: 2 }],
    });
  });

  it("starts empty for the server and hydration, whatever is saved", () => {
    useCartStore.getState().add("kesari-oven", "ladi-pav");
    expect(useCartStore.getInitialState().carts).toEqual({});
  });

  it("reloads when another tab changes the saved cart", async () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        state: { carts: { "kesari-oven": [{ slug: "rusk", quantity: 4 }] } },
        version: 1,
      }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: CART_STORAGE_KEY }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(linesOf(useCartStore.getState().carts, "kesari-oven")).toEqual([
      { slug: "rusk", quantity: 4 },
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
      expect(() => add("kesari-oven", "ladi-pav")).not.toThrow();
      expect(itemCount(useCartStore.getState().carts, "kesari-oven")).toBe(1);
      expect(() => clear("kesari-oven")).not.toThrow();
      expect(itemCount(useCartStore.getState().carts, "kesari-oven")).toBe(0);
    } finally {
      setItem.mockRestore();
    }
  });
});

// The cart store in a browser that refuses storage altogether: reading
// `localStorage` itself throws (Chrome with a site's data blocked, some
// private modes). Zustand's persist then sets nothing up, so the store has
// no `persist` at all. The module must still load, because every shop page
// and the checkout import it; the cart then lives in memory for the visit.
//
// In its own file: each test loads the module fresh with the getter
// already throwing, which is the only moment the failure can happen (the
// module's last lines run once, when it is first imported).
import { afterEach, describe, expect, it, vi } from "vitest";
import { itemCount, linesOf } from "./cart";

const PAV = "11111111-1111-4111-8111-111111111111";

const working = Object.getOwnPropertyDescriptor(globalThis, "localStorage")!;

/** Loads the cart store as a page would, with storage refused. */
async function loadWithStorageBlocked() {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException(
        "Access is denied for this document.",
        "SecurityError",
      );
    },
  });
  vi.resetModules();
  // persist says so on every change; expected here, and nothing to read.
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return import("./cart-store");
}

afterEach(() => {
  Object.defineProperty(globalThis, "localStorage", working);
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("the cart store with storage blocked", () => {
  it("loads, and keeps the cart in memory", async () => {
    const { useCartStore } = await loadWithStorageBlocked();
    const { add, clear } = useCartStore.getState();
    add("kesari-oven", PAV);
    add("kesari-oven", PAV);
    expect(linesOf(useCartStore.getState().carts, "kesari-oven")).toEqual([
      { productId: PAV, quantity: 2 },
    ]);
    clear("kesari-oven");
    expect(itemCount(useCartStore.getState().carts, "kesari-oven")).toBe(0);
  });

  it("has no old cart to merge, and doesn't throw looking for one", async () => {
    const { absorbOldCart, useCartStore } = await loadWithStorageBlocked();
    expect(() => absorbOldCart()).not.toThrow();
    expect(useCartStore.getState().carts).toEqual({});
  });
});

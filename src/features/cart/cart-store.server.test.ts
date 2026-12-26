// @vitest-environment node
//
// The cart store on the server, where there is no browser. On Node 26 the
// name `localStorage` exists there too: with no storage file configured it
// reads as undefined and Node prints a warning, where Node 24 threw.
// The store must not ask for it: persist should set nothing up, exactly as
// in a browser that refuses storage, and the cart starts empty in memory.
import { afterEach, describe, expect, it, vi } from "vitest";

const real = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

afterEach(() => {
  if (real) Object.defineProperty(globalThis, "localStorage", real);
  else Reflect.deleteProperty(globalThis, "localStorage");
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("the cart store on the server", () => {
  it("never reads localStorage, and sets up no saving", async () => {
    const read = vi.fn(() => undefined);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: read,
    });
    vi.resetModules();

    const { useCartStore } = await import("./cart-store");

    expect(typeof window).toBe("undefined");
    expect(read).not.toHaveBeenCalled();
    // No storage, so Zustand leaves the store without its `persist` API.
    expect((useCartStore as { persist?: unknown }).persist).toBeUndefined();
    expect(useCartStore.getState().carts).toEqual({});
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CART_STORAGE_KEY,
  OLD_CART_STORAGE_KEY,
} from "@/features/cart/cart-store";
import { emptyCartScript } from "./empty-cart-script";
import { saveLastOrder } from "./last-order";

const SHOP = "kesari-oven";
const LINE = [{ productId: "p1", quantity: 1 }];

/** Runs the script as the page would; true if it marked the cart empty. */
function marksEmpty(shop = SHOP): boolean {
  const tag = document.createElement("script");
  tag.textContent = emptyCartScript(shop);
  document.head.append(tag);
  tag.remove();
  return document.documentElement.dataset.cart === "empty";
}

function save(state: unknown) {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ state, version: 2 }));
}

function reset() {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  delete document.documentElement.dataset.cart;
}
beforeEach(reset);
afterEach(reset);

describe("emptyCartScript", () => {
  it("marks the cart empty when nothing is saved for this shop", () => {
    expect(marksEmpty()).toBe(true);
  });

  it("marks it empty when only another shop has a cart", () => {
    save({ carts: { "other-shop": LINE }, legacy: {} });
    expect(marksEmpty()).toBe(true);
  });

  it.each([
    ["this shop has lines", { carts: { [SHOP]: LINE }, legacy: {} }],
    ["it has lines saved by slug", { carts: {}, legacy: { [SHOP]: LINE } }],
  ])("stays quiet when %s", (_, state) => {
    save(state);
    expect(marksEmpty()).toBe(false);
  });

  it("stays quiet when an old tab saved a cart under the old key", () => {
    localStorage.setItem(OLD_CART_STORAGE_KEY, "{}");
    expect(marksEmpty()).toBe(false);
  });

  it("stays quiet when this tab has just paid (one more button to come)", () => {
    saveLastOrder(SHOP, "token");
    expect(marksEmpty()).toBe(false);
  });

  it("stays quiet when the saved cart can't be read", () => {
    localStorage.setItem(CART_STORAGE_KEY, "not json");
    expect(marksEmpty()).toBe(false);
  });

  it("stays quiet when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(marksEmpty()).toBe(false);
  });

  it("can't be ended early by a value holding a closing tag", () => {
    expect(emptyCartScript("</script><b>")).not.toContain("<");
  });
});

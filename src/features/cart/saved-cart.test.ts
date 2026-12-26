import { describe, expect, it } from "vitest";
import { MAX_QUANTITY } from "./quantity";
import { parseSavedCarts } from "./saved-cart";

const PAV = "11111111-1111-4111-8111-111111111111";
const BREAD = "22222222-2222-4222-8222-222222222222";
const JASMINE = "33333333-3333-4333-8333-333333333333";

describe("parseSavedCarts", () => {
  it("keeps a well-formed cart as it is", () => {
    const saved = {
      carts: {
        "kesari-oven": [
          { productId: PAV, quantity: 2 },
          { productId: BREAD, quantity: 1 },
        ],
        "mallige-flowers": [{ productId: JASMINE, quantity: 3 }],
      },
    };
    expect(parseSavedCarts(saved)).toEqual({ carts: saved.carts, legacy: {} });
  });

  it("gives an empty cart for missing or unreadable data", () => {
    const empty = { carts: {}, legacy: {} };
    expect(parseSavedCarts(undefined)).toEqual(empty);
    expect(parseSavedCarts(null)).toEqual(empty);
    expect(parseSavedCarts("cart")).toEqual(empty);
    expect(parseSavedCarts({ carts: [] })).toEqual(empty);
    expect(parseSavedCarts({ items: {} })).toEqual(empty);
  });

  it("drops bad lines but keeps the good ones", () => {
    const saved = {
      carts: {
        "kesari-oven": [
          { productId: PAV, quantity: 2 },
          { productId: BREAD, quantity: 2.5 },
          { productId: JASMINE, quantity: 0 },
          { productId: BREAD, quantity: MAX_QUANTITY + 1 },
          { productId: "not-a-uuid", quantity: 1 },
          { productId: PAV },
          "not a line",
        ],
      },
    };
    expect(parseSavedCarts(saved).carts).toEqual({
      "kesari-oven": [{ productId: PAV, quantity: 2 }],
    });
  });

  it("drops a shop with a bad name, no lines left, or no list", () => {
    const saved = {
      carts: {
        "../admin": [{ productId: PAV, quantity: 1 }],
        "kesari-oven": [{ productId: PAV, quantity: -1 }],
        "mallige-flowers": { productId: JASMINE, quantity: 1 },
      },
    };
    expect(parseSavedCarts(saved)).toEqual({ carts: {}, legacy: {} });
  });

  it("keeps the first line when a product is listed twice", () => {
    const saved = {
      carts: {
        "kesari-oven": [
          { productId: PAV, quantity: 2 },
          { productId: PAV, quantity: 5 },
        ],
      },
    };
    expect(parseSavedCarts(saved).carts).toEqual({
      "kesari-oven": [{ productId: PAV, quantity: 2 }],
    });
  });

  // Saved before 24 Dec 2026: products by slug. Set aside, not dropped and
  // not trusted as ids, until the shop's products are known.
  it("sets an old cart's slug lines aside as legacy", () => {
    const saved = {
      carts: {
        "kesari-oven": [
          { slug: "ladi-pav", quantity: 2 },
          { slug: "Bad Slug", quantity: 1 },
          { slug: "ladi-pav", quantity: 4 },
        ],
      },
    };
    expect(parseSavedCarts(saved)).toEqual({
      carts: {},
      legacy: { "kesari-oven": [{ slug: "ladi-pav", quantity: 2 }] },
    });
  });

  it("reads back legacy lines saved beside id lines", () => {
    const saved = {
      carts: { "kesari-oven": [{ productId: PAV, quantity: 1 }] },
      legacy: { "kesari-oven": [{ slug: "milk-bread", quantity: 3 }] },
    };
    expect(parseSavedCarts(saved)).toEqual(saved);
  });
});

import { describe, expect, it } from "vitest";
import { adoptLegacyLines, mergeSavedCarts } from "./legacy-cart";
import { MAX_QUANTITY } from "./quantity";

const PAV = "11111111-1111-4111-8111-111111111111";
const BREAD = "22222222-2222-4222-8222-222222222222";
const products = [
  { id: PAV, slug: "ladi-pav" },
  { id: BREAD, slug: "milk-bread" },
];

describe("adoptLegacyLines", () => {
  it("turns a shop's old slug lines into id lines, in their order", () => {
    const saved = {
      carts: {},
      legacy: {
        "kesari-oven": [
          { slug: "milk-bread", quantity: 1 },
          { slug: "ladi-pav", quantity: 2 },
        ],
      },
    };
    expect(adoptLegacyLines(saved, "kesari-oven", products)).toEqual({
      carts: {
        "kesari-oven": [
          { productId: BREAD, quantity: 1 },
          { productId: PAV, quantity: 2 },
        ],
      },
      legacy: {},
    });
  });

  it("drops a slug the shop no longer has (it couldn't be ordered)", () => {
    const saved = {
      carts: {},
      legacy: {
        "kesari-oven": [
          { slug: "plum-cake", quantity: 1 },
          { slug: "ladi-pav", quantity: 1 },
        ],
      },
    };
    expect(adoptLegacyLines(saved, "kesari-oven", products).carts).toEqual({
      "kesari-oven": [{ productId: PAV, quantity: 1 }],
    });
  });

  // An old tab's cart is a copy of the same cart: adding would count it
  // twice. The larger quantity wins; nothing is lowered.
  it("keeps the larger quantity for a product already in the cart", () => {
    const bigger = {
      carts: { "kesari-oven": [{ productId: PAV, quantity: 2 }] },
      legacy: { "kesari-oven": [{ slug: "ladi-pav", quantity: 5 }] },
    };
    expect(adoptLegacyLines(bigger, "kesari-oven", products).carts).toEqual({
      "kesari-oven": [{ productId: PAV, quantity: 5 }],
    });
    const smaller = {
      carts: { "kesari-oven": [{ productId: PAV, quantity: MAX_QUANTITY }] },
      legacy: { "kesari-oven": [{ slug: "ladi-pav", quantity: 5 }] },
    };
    expect(adoptLegacyLines(smaller, "kesari-oven", products).carts).toEqual({
      "kesari-oven": [{ productId: PAV, quantity: MAX_QUANTITY }],
    });
  });

  it("leaves other shops' old lines, and changes nothing without any", () => {
    const saved = {
      carts: {},
      legacy: { "mallige-flowers": [{ slug: "jasmine", quantity: 1 }] },
    };
    expect(adoptLegacyLines(saved, "kesari-oven", products)).toBe(saved);
  });
});

describe("mergeSavedCarts", () => {
  it("folds an old tab's cart in: adds lines, keeps the larger, lowers nothing", () => {
    const into = {
      carts: {
        "kesari-oven": [
          { productId: PAV, quantity: 3 },
          { productId: BREAD, quantity: 1 },
        ],
      },
      legacy: { "kesari-oven": [{ slug: "rava-rusk", quantity: 2 }] },
    };
    const from = {
      carts: { "kesari-oven": [{ productId: PAV, quantity: 1 }] },
      legacy: {
        "kesari-oven": [
          { slug: "rava-rusk", quantity: 4 },
          { slug: "plum-cake", quantity: 1 },
        ],
        "mallige-flowers": [{ slug: "jasmine", quantity: 2 }],
      },
    };
    expect(mergeSavedCarts(into, from)).toEqual({
      carts: {
        "kesari-oven": [
          { productId: PAV, quantity: 3 },
          { productId: BREAD, quantity: 1 },
        ],
      },
      legacy: {
        "kesari-oven": [
          { slug: "rava-rusk", quantity: 4 },
          { slug: "plum-cake", quantity: 1 },
        ],
        "mallige-flowers": [{ slug: "jasmine", quantity: 2 }],
      },
    });
  });

  it("gives the same cart when the same old cart is merged twice", () => {
    const from = {
      carts: {},
      legacy: { "kesari-oven": [{ slug: "ladi-pav", quantity: 2 }] },
    };
    const once = mergeSavedCarts({ carts: {}, legacy: {} }, from);
    expect(mergeSavedCarts(once, from)).toEqual(once);
  });
});

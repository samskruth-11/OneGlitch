import { describe, expect, it } from "vitest";
import { MAX_QUANTITY } from "./quantity";
import { parseSavedCarts } from "./saved-cart";

describe("parseSavedCarts", () => {
  it("keeps a well-formed cart as it is", () => {
    const saved = {
      carts: {
        "kesari-oven": [
          { slug: "ladi-pav", quantity: 2 },
          { slug: "milk-bread", quantity: 1 },
        ],
        "mallige-flowers": [{ slug: "jasmine-string", quantity: 3 }],
      },
    };
    expect(parseSavedCarts(saved)).toEqual(saved.carts);
  });

  it("gives an empty cart for missing or unreadable data", () => {
    expect(parseSavedCarts(undefined)).toEqual({});
    expect(parseSavedCarts(null)).toEqual({});
    expect(parseSavedCarts("cart")).toEqual({});
    expect(parseSavedCarts({ carts: [] })).toEqual({});
    expect(parseSavedCarts({ items: {} })).toEqual({});
  });

  it("drops bad lines but keeps the good ones", () => {
    const saved = {
      carts: {
        "kesari-oven": [
          { slug: "ladi-pav", quantity: 2 },
          { slug: "milk-bread", quantity: 2.5 },
          { slug: "plum-cake", quantity: 0 },
          { slug: "rusk", quantity: MAX_QUANTITY + 1 },
          { slug: "Bad Slug", quantity: 1 },
          { slug: "bun" },
          "not a line",
        ],
      },
    };
    expect(parseSavedCarts(saved)).toEqual({
      "kesari-oven": [{ slug: "ladi-pav", quantity: 2 }],
    });
  });

  it("drops a shop with a bad name, no lines left, or no list", () => {
    const saved = {
      carts: {
        "../admin": [{ slug: "ladi-pav", quantity: 1 }],
        "kesari-oven": [{ slug: "ladi-pav", quantity: -1 }],
        "mallige-flowers": { slug: "jasmine-string", quantity: 1 },
      },
    };
    expect(parseSavedCarts(saved)).toEqual({});
  });

  it("keeps the first line when a product is listed twice", () => {
    const saved = {
      carts: {
        "kesari-oven": [
          { slug: "ladi-pav", quantity: 2 },
          { slug: "ladi-pav", quantity: 5 },
        ],
      },
    };
    expect(parseSavedCarts(saved)).toEqual({
      "kesari-oven": [{ slug: "ladi-pav", quantity: 2 }],
    });
  });
});

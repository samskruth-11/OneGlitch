import { describe, expect, it } from "vitest";
import {
  addOne,
  clearCart,
  itemCount,
  linesOf,
  quantityOf,
  removePurchased,
  setQuantity,
  type Carts,
} from "./cart";
import { MAX_QUANTITY } from "./quantity";

// Product ids are opaque strings to these rules; readable ones keep the
// tests short (the real ones are uuids, checked when a cart is read).
const empty: Carts = {};
const oneShop: Carts = {
  "kesari-oven": [
    { productId: "ladi-pav", quantity: 2 },
    { productId: "milk-bread", quantity: 1 },
  ],
};

describe("reading a cart", () => {
  it("gives the same empty list for a shop with no cart", () => {
    expect(linesOf(empty, "kesari-oven")).toEqual([]);
    expect(linesOf(empty, "kesari-oven")).toBe(linesOf(empty, "other"));
  });

  it("counts products, not units, per shop", () => {
    // 2 ladi pav + 1 milk bread: 2 items.
    expect(itemCount(oneShop, "kesari-oven")).toBe(2);
    expect(itemCount(oneShop, "mallige-flowers")).toBe(0);
    expect(quantityOf(oneShop, "kesari-oven", "ladi-pav")).toBe(2);
    expect(quantityOf(oneShop, "kesari-oven", "plum-cake")).toBe(0);
  });
});

describe("setQuantity", () => {
  it("adds a new product at the end, and keeps a changed one in place", () => {
    const added = setQuantity(oneShop, "kesari-oven", "plum-cake", 1);
    expect(linesOf(added, "kesari-oven").map((l) => l.productId)).toEqual([
      "ladi-pav",
      "milk-bread",
      "plum-cake",
    ]);
    const changed = setQuantity(added, "kesari-oven", "ladi-pav", 5);
    expect(linesOf(changed, "kesari-oven")[0]).toEqual({
      productId: "ladi-pav",
      quantity: 5,
    });
  });

  it("removes a line at 0, and drops a shop left empty", () => {
    const one = setQuantity(empty, "kesari-oven", "ladi-pav", 1);
    expect(setQuantity(one, "kesari-oven", "ladi-pav", 0)).toEqual({});
    const fewer = setQuantity(oneShop, "kesari-oven", "milk-bread", 0);
    expect(linesOf(fewer, "kesari-oven")).toEqual([
      { productId: "ladi-pav", quantity: 2 },
    ]);
  });

  it("keeps shops apart", () => {
    const both = setQuantity(oneShop, "mallige-flowers", "jasmine", 1);
    expect(itemCount(both, "kesari-oven")).toBe(2);
    expect(itemCount(both, "mallige-flowers")).toBe(1);
  });

  it("clamps to 0 and MAX_QUANTITY", () => {
    expect(setQuantity(empty, "s", "p", MAX_QUANTITY + 5)).toEqual({
      s: [{ productId: "p", quantity: MAX_QUANTITY }],
    });
    expect(setQuantity(oneShop, "kesari-oven", "ladi-pav", -3)).toEqual({
      "kesari-oven": [{ productId: "milk-bread", quantity: 1 }],
    });
  });

  it("returns the same object when nothing changes", () => {
    expect(setQuantity(oneShop, "kesari-oven", "ladi-pav", 2)).toBe(oneShop);
    expect(setQuantity(oneShop, "kesari-oven", "plum-cake", 0)).toBe(oneShop);
  });

  it("never changes its input", () => {
    const before = structuredClone(oneShop);
    setQuantity(oneShop, "kesari-oven", "ladi-pav", 9);
    setQuantity(oneShop, "kesari-oven", "milk-bread", 0);
    expect(oneShop).toEqual(before);
  });

  it("refuses a quantity that isn't a whole number", () => {
    expect(() => setQuantity(empty, "s", "p", 2.5)).toThrow(RangeError);
    expect(() => setQuantity(empty, "s", "p", Number.NaN)).toThrow(RangeError);
  });
});

describe("addOne", () => {
  it("adds 1, up to the limit", () => {
    const first = addOne(empty, "s", "p");
    expect(quantityOf(first, "s", "p")).toBe(1);
    expect(quantityOf(addOne(first, "s", "p"), "s", "p")).toBe(2);
    const full = setQuantity(empty, "s", "p", MAX_QUANTITY);
    expect(addOne(full, "s", "p")).toBe(full);
  });
});

describe("clearCart", () => {
  it("empties one shop's cart and keeps the others", () => {
    const twoShops: Carts = {
      ...oneShop,
      "mallige-flowers": [{ productId: "jasmine", quantity: 1 }],
    };
    expect(clearCart(twoShops, "kesari-oven")).toEqual({
      "mallige-flowers": [{ productId: "jasmine", quantity: 1 }],
    });
  });

  it("returns the same object when the shop has no cart", () => {
    expect(clearCart(oneShop, "tulasi-kirana")).toBe(oneShop);
  });
});

describe("removePurchased", () => {
  it("takes the order's quantities out and keeps what was added since", () => {
    expect(
      removePurchased(oneShop, "kesari-oven", [
        { productId: "ladi-pav", quantity: 1 },
        { productId: "milk-bread", quantity: 1 },
      ]),
    ).toEqual({ "kesari-oven": [{ productId: "ladi-pav", quantity: 1 }] });
  });

  it("drops the shop's cart when the order held all of it, or more", () => {
    expect(
      removePurchased(oneShop, "kesari-oven", [
        { productId: "ladi-pav", quantity: 5 },
        { productId: "milk-bread", quantity: 1 },
      ]),
    ).toEqual({});
  });

  it("leaves a cart the order shares nothing with as it is (the same object)", () => {
    const order = [{ productId: "plum-cake", quantity: 2 }];
    expect(removePurchased(oneShop, "kesari-oven", order)).toBe(oneShop);
    expect(removePurchased(oneShop, "tulasi-kirana", order)).toBe(oneShop);
    expect(removePurchased(empty, "kesari-oven", order)).toBe(empty);
  });

  it("doesn't change the cart it was given", () => {
    const before = structuredClone(oneShop);
    removePurchased(oneShop, "kesari-oven", [
      { productId: "ladi-pav", quantity: 1 },
    ]);
    expect(oneShop).toEqual(before);
  });
});

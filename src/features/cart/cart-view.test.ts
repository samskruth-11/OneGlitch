import { describe, expect, it } from "vitest";
import { cartView, orderableLines } from "./cart-view";
import { bakeryProducts as products, cartProduct } from "./test-fixtures";

describe("cartView", () => {
  it("prices lines from today's catalogue, in the cart's order", () => {
    const view = cartView(
      [
        { slug: "milk-bread", quantity: 2 },
        { slug: "ladi-pav", quantity: 3 },
      ],
      products,
    );
    expect(view.lines.map((l) => [l.slug, l.status])).toEqual([
      ["milk-bread", "available"],
      ["ladi-pav", "available"],
    ]);
    expect(view.lines[0]).toMatchObject({ totalPaise: 9100 });
    expect(view.subtotalPaise).toBe(9100 + 12000);
    // Two products (2 + 3 units): 2 items.
    expect(view.orderableCount).toBe(2);
  });

  it("keeps a sold-out product, outside the subtotal", () => {
    const view = cartView(
      [
        { slug: "plum-cake", quantity: 1 },
        { slug: "ladi-pav", quantity: 1 },
      ],
      products,
    );
    expect(view.lines[0]).toMatchObject({ status: "soldOut", totalPaise: 0 });
    expect(view.subtotalPaise).toBe(4000);
    expect(view.orderableCount).toBe(1);
  });

  it("marks a product the shop no longer sells, outside the subtotal", () => {
    const view = cartView([{ slug: "old-rusk", quantity: 2 }], products);
    expect(view.lines).toEqual([
      { status: "unavailable", slug: "old-rusk", quantity: 2 },
    ]);
    expect(view.subtotalPaise).toBe(0);
    expect(view.orderableCount).toBe(0);
  });

  it("follows a price change", () => {
    const lines = [{ slug: "ladi-pav", quantity: 2 }];
    expect(cartView(lines, products).subtotalPaise).toBe(8000);
    const dearer = cartProduct({ slug: "ladi-pav", pricePaise: 4200 });
    expect(cartView(lines, [dearer]).subtotalPaise).toBe(8400);
  });

  it("is empty for an empty cart", () => {
    expect(cartView([], products)).toEqual({
      lines: [],
      orderableCount: 0,
      subtotalPaise: 0,
    });
  });
});

describe("orderableLines", () => {
  it("sends only what can be ordered today: slugs and quantities", () => {
    const view = cartView(
      [
        { slug: "ladi-pav", quantity: 2 },
        { slug: "plum-cake", quantity: 1 },
        { slug: "old-rusk", quantity: 3 },
        { slug: "milk-bread", quantity: 1 },
      ],
      products,
    );
    expect(orderableLines(view)).toEqual([
      { slug: "ladi-pav", quantity: 2 },
      { slug: "milk-bread", quantity: 1 },
    ]);
  });

  it("is empty when nothing can be ordered", () => {
    const view = cartView([{ slug: "plum-cake", quantity: 1 }], products);
    expect(orderableLines(view)).toEqual([]);
  });
});

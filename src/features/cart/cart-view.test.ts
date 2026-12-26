import { describe, expect, it } from "vitest";
import { cartView, orderableLines } from "./cart-view";
import { bakeryProducts as products, cartProduct, idOf } from "./test-fixtures";

/** A cart line for the fixture product with this slug. */
const line = (slug: string, quantity: number) => ({
  productId: idOf(slug),
  quantity,
});

describe("cartView", () => {
  it("prices lines from today's catalogue, in the cart's order", () => {
    const view = cartView(
      [line("milk-bread", 2), line("ladi-pav", 3)],
      products,
    );
    expect(view.lines.map((l) => [l.productId, l.status])).toEqual([
      [idOf("milk-bread"), "available"],
      [idOf("ladi-pav"), "available"],
    ]);
    expect(view.lines[0]).toMatchObject({ totalPaise: 9100 });
    expect(view.subtotalPaise).toBe(9100 + 12000);
    // Two products (2 + 3 units): 2 items.
    expect(view.orderableCount).toBe(2);
  });

  it("keeps a sold-out product, outside the subtotal", () => {
    const view = cartView(
      [line("plum-cake", 1), line("ladi-pav", 1)],
      products,
    );
    expect(view.lines[0]).toMatchObject({ status: "soldOut", totalPaise: 0 });
    expect(view.subtotalPaise).toBe(4000);
    expect(view.orderableCount).toBe(1);
  });

  it("marks a product the shop no longer sells, outside the subtotal", () => {
    const view = cartView([line("old-rusk", 2)], products);
    expect(view.lines).toEqual([
      { status: "unavailable", productId: idOf("old-rusk"), quantity: 2 },
    ]);
    expect(view.subtotalPaise).toBe(0);
    expect(view.orderableCount).toBe(0);
  });

  // The reason carts hold ids: a slug is an address the shop can change, or
  // give to another product, while the cart waits.
  it("follows a product by id when its slug changes or is reused", () => {
    const renamed = cartProduct({
      id: idOf("ladi-pav"),
      slug: "ladi-pav-6-pcs",
      name: "Ladi pav (6 pcs)",
    });
    const tookOldSlug = cartProduct({
      id: idOf("something-else"),
      slug: "ladi-pav",
      name: "Ladi pav (12 pcs)",
      pricePaise: 7000,
    });
    const view = cartView([line("ladi-pav", 1)], [tookOldSlug, renamed]);
    expect(view.lines[0]).toMatchObject({
      status: "available",
      product: { name: "Ladi pav (6 pcs)" },
    });
    expect(view.subtotalPaise).toBe(4000);
  });

  it("follows a price change", () => {
    const lines = [line("ladi-pav", 2)];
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
  it("sends only what can be ordered today: product ids and quantities", () => {
    const view = cartView(
      [
        line("ladi-pav", 2),
        line("plum-cake", 1),
        line("old-rusk", 3),
        line("milk-bread", 1),
      ],
      products,
    );
    expect(orderableLines(view)).toEqual([
      line("ladi-pav", 2),
      line("milk-bread", 1),
    ]);
  });

  it("is empty when nothing can be ordered", () => {
    const view = cartView([line("plum-cake", 1)], products);
    expect(orderableLines(view)).toEqual([]);
  });
});

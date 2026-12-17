// What the cart sheet shows: the saved lines (what and how many) joined with
// the shop's *current* catalogue (DECISIONS 2026-12-09), so names, prices
// and stock are always today's. Pure, so the money is tested without React.
//
// - An available line is priced: unit price × quantity, in whole paise.
// - A product sold out today stays in the cart (it may be back tomorrow)
//   but isn't in the subtotal.
// - A product the shop no longer sells (deleted, or its slug changed) shows
//   as "no longer available" with its slug only, so the shopper can remove
//   it; it isn't in the subtotal either.
// The subtotal is only for display: the server recomputes the order's total
// from the database when the order is placed (Step 27).
import type { CartLine } from "./cart";

/** A product as the cart needs it, built on the server from the catalogue. */
export type CartProduct = {
  slug: string;
  /** In the page's language. */
  name: string;
  pricePaise: number;
  inStock: boolean;
  imageSrc: string | null;
};

export type CartViewLine =
  | {
      status: "available" | "soldOut";
      slug: string;
      quantity: number;
      product: CartProduct;
      /** pricePaise × quantity; 0 when sold out. */
      totalPaise: number;
    }
  | { status: "unavailable"; slug: string; quantity: number };

export type CartView = {
  lines: CartViewLine[];
  /** Items that can be ordered now: available products, not units. */
  orderableCount: number;
  /** The available lines' totals, in paise. */
  subtotalPaise: number;
};

export function cartView(
  lines: readonly CartLine[],
  products: readonly CartProduct[],
): CartView {
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const view: CartViewLine[] = lines.map(({ slug, quantity }) => {
    const product = bySlug.get(slug);
    if (!product) return { status: "unavailable", slug, quantity };
    return product.inStock
      ? {
          status: "available",
          slug,
          quantity,
          product,
          totalPaise: product.pricePaise * quantity,
        }
      : { status: "soldOut", slug, quantity, product, totalPaise: 0 };
  });

  let orderableCount = 0;
  let subtotalPaise = 0;
  for (const line of view) {
    if (line.status !== "available") continue;
    orderableCount += 1;
    subtotalPaise += line.totalPaise;
  }
  return { lines: view, orderableCount, subtotalPaise };
}

/**
 * What an order sends: the available lines' slugs and quantities, nothing
 * else (no names, no prices: the server reads those itself). Sold-out and
 * no-longer-sold lines stay in the cart but aren't ordered, matching the
 * subtotal the shopper sees.
 */
export function orderableLines(view: CartView): CartLine[] {
  return view.lines
    .filter((line) => line.status === "available")
    .map(({ slug, quantity }) => ({ slug, quantity }));
}

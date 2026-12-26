// Carts saved before 24 Dec 2026 (products by slug), turned into the cart
// of today (products by id). Pure.
//
// Two things, both "merge, never replace":
//   adoptLegacyLines  once the shop's products are known
//                     (useAdoptLegacyCart): each old line becomes the
//                     product that has that slug in the shop's catalogue
//                     at that moment, the same product the old cart would
//                     have ordered, so the shopper finds the cart they
//                     left; the cart and the checkout then show its name
//                     and price before anything is paid. A slug the shop
//                     no longer has is dropped: the old cart showed that
//                     line as "no longer available" and couldn't order it.
//   mergeSavedCarts   when a tab still running the old code writes the old
//                     storage key (cart-store.ts): its lines are folded
//                     into the cart instead of overwriting it.
// A product in both keeps the LARGER quantity, not the sum: the old tab's
// cart is a copy of the same cart, so it would be counted twice, and an
// old tab that writes again would add its whole cart again each time.
import { type Carts, quantityOf, setQuantity } from "./cart";
import type { LegacyCarts, LegacyLine, SavedCarts } from "./saved-cart";

export function adoptLegacyLines(
  saved: SavedCarts,
  shop: string,
  products: readonly { id: string; slug: string }[],
): SavedCarts {
  const lines = saved.legacy[shop];
  if (!lines) return saved;
  const idBySlug = new Map(products.map((p) => [p.slug, p.id]));
  let carts: Carts = saved.carts;
  for (const line of lines) {
    const id = idBySlug.get(line.slug);
    if (!id) continue;
    carts = atLeast(carts, shop, id, line.quantity);
  }
  const legacy = Object.fromEntries(
    Object.entries(saved.legacy).filter(([key]) => key !== shop),
  );
  return { carts, legacy };
}

/** `from`'s lines folded into `into`; never removes or lowers a line. */
export function mergeSavedCarts(
  into: SavedCarts,
  from: SavedCarts,
): SavedCarts {
  let carts = into.carts;
  for (const [shop, lines] of Object.entries(from.carts)) {
    for (const line of lines) {
      carts = atLeast(carts, shop, line.productId, line.quantity);
    }
  }
  const legacy: Record<string, readonly LegacyLine[]> = { ...into.legacy };
  for (const [shop, lines] of Object.entries(from.legacy)) {
    legacy[shop] = mergeLegacy(legacy[shop] ?? [], lines);
  }
  return { carts, legacy: legacy as LegacyCarts };
}

function atLeast(carts: Carts, shop: string, id: string, quantity: number) {
  const now = quantityOf(carts, shop, id);
  return quantity > now ? setQuantity(carts, shop, id, quantity) : carts;
}

function mergeLegacy(
  into: readonly LegacyLine[],
  from: readonly LegacyLine[],
): LegacyLine[] {
  const merged = [...into];
  for (const line of from) {
    const i = merged.findIndex((l) => l.slug === line.slug);
    if (i === -1) merged.push(line);
    else if (line.quantity > merged[i]!.quantity) merged[i] = line;
  }
  return merged;
}

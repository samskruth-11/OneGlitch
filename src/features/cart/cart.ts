// The cart's rules, as pure functions over plain data, so they're tested
// without React or browser storage. The store (Step 25b) only calls these.
//
// Shape: one cart per shop (SPEC §4), each a list of lines in the order they
// were first added. A line is only *what* and *how many*: the product's
// database id and a quantity. Never the slug (since 24 Dec 2026): a slug is
// the product's web address, which the shop can change or give to another
// product while the cart waits, and then the cart would order something
// else. Names, prices and stock come from the shop's current catalogue
// whenever the cart is shown (DECISIONS 2026-12-09), and the server
// recomputes everything when the order is placed: nothing here is trusted
// for money.
//
// Every function returns the same object when nothing changed, so React and
// the store can skip work, and never mutates its input.
import { MAX_QUANTITY } from "./quantity";

export type CartLine = {
  readonly productId: string;
  readonly quantity: number;
};

/** Every shop's cart, by shop slug. */
export type Carts = Readonly<Record<string, readonly CartLine[]>>;

/** One shared empty list, so "no cart yet" is always the same value. */
const NO_LINES: readonly CartLine[] = Object.freeze([]);

/** A shop's lines, in the order they were added. */
export function linesOf(carts: Carts, shop: string): readonly CartLine[] {
  return carts[shop] ?? NO_LINES;
}

/** How many of one product are in a shop's cart (0 when none). */
export function quantityOf(
  carts: Carts,
  shop: string,
  productId: string,
): number {
  return (
    linesOf(carts, shop).find((line) => line.productId === productId)
      ?.quantity ?? 0
  );
}

/**
 * Items in a shop's cart: how many different products, not units (what the
 * badge shows). 3 loaves of one bread is 1 item; the line shows the 3
 * (DECISIONS, 11 Dec 2026).
 */
export function itemCount(carts: Carts, shop: string): number {
  return linesOf(carts, shop).length;
}

/**
 * Sets one product's quantity, kept between 0 and MAX_QUANTITY. 0 removes
 * the line; a shop left with no lines is dropped. A new product goes to the
 * end; a changed one keeps its place. Throws on a quantity that isn't a whole
 * number, so a bug can't put "2.5 loaves" in a cart.
 */
export function setQuantity(
  carts: Carts,
  shop: string,
  productId: string,
  quantity: number,
): Carts {
  if (!Number.isInteger(quantity)) {
    throw new RangeError(`Not a whole quantity: ${quantity}`);
  }
  const next = Math.min(MAX_QUANTITY, Math.max(0, quantity));
  const lines = linesOf(carts, shop);
  const index = lines.findIndex((line) => line.productId === productId);
  if ((index === -1 ? 0 : lines[index]!.quantity) === next) return carts;

  const updated =
    index === -1
      ? [...lines, { productId, quantity: next }]
      : next === 0
        ? lines.filter((_, i) => i !== index)
        : lines.map((line, i) =>
            i === index ? { productId, quantity: next } : line,
          );

  if (updated.length === 0) return clearCart(carts, shop);
  return { ...carts, [shop]: updated };
}

/** One more of a product (the "Add" button and the stepper's +). */
export function addOne(carts: Carts, shop: string, productId: string): Carts {
  return setQuantity(
    carts,
    shop,
    productId,
    quantityOf(carts, shop, productId) + 1,
  );
}

/**
 * Takes an order's lines out of a shop's cart: each quantity goes down by
 * what the order holds, a line that reaches 0 goes, and lines the order
 * doesn't have stay. For an order that turned out to be paid already
 * (use-place-order.ts): what the shopper added since isn't in it, so it
 * stays in the cart.
 */
export function removePurchased(
  carts: Carts,
  shop: string,
  purchased: readonly CartLine[],
): Carts {
  const bought = new Map(
    purchased.map((line) => [line.productId, line.quantity]),
  );
  const lines = linesOf(carts, shop);
  const left = lines.flatMap((line) => {
    const quantity = line.quantity - (bought.get(line.productId) ?? 0);
    return quantity > 0 ? [{ productId: line.productId, quantity }] : [];
  });
  if (left.length === 0) return clearCart(carts, shop);
  const same =
    left.length === lines.length &&
    left.every((line, i) => line.quantity === lines[i]!.quantity);
  return same ? carts : { ...carts, [shop]: left };
}

/**
 * Empties one shop's cart (after its order is paid), every line, sold-out
 * ones too: they belonged to that checkout. Other shops' carts stay.
 */
export function clearCart(carts: Carts, shop: string): Carts {
  if (!(shop in carts)) return carts;
  return Object.fromEntries(
    Object.entries(carts).filter(([key]) => key !== shop),
  );
}

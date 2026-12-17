/**
 * Quantity rules for a cart line, in one place.
 *
 * A small shop sells to households, so one line is capped at MAX_QUANTITY;
 * an order bigger than that is unusual enough to be a phone call. The server
 * checks the same limit when the order is placed (Step 27): the client's
 * number is never trusted.
 */
export const MAX_QUANTITY = 20;

/**
 * The quantity after pressing − (delta -1) or + (delta +1), kept between
 * `min` and `max`. Throws on a value that isn't a whole number, so a bug
 * can't turn into "2.5 loaves".
 */
export function stepQuantity(
  value: number,
  delta: -1 | 1,
  { min = 0, max = MAX_QUANTITY }: { min?: number; max?: number } = {},
): number {
  if (!Number.isInteger(value)) {
    throw new RangeError(`Not a whole quantity: ${value}`);
  }
  return Math.min(max, Math.max(min, value + delta));
}

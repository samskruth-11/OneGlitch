/**
 * A short reference for an order, for the shopper and the shop to quote
 * ("Order 0B7C2F4E"): the first 8 characters of its id, in capitals. For
 * people only: anything that looks an order up uses the full id. 8 hex
 * characters are 4 billion values, so two orders of one small shop sharing
 * one is very unlikely; if they did, the shop would see both.
 *
 * Shared by the payment-done screen (through
 * src/features/checkout/order-reference.ts) and the receipt email (the
 * webhook, Deno), so both show the same reference. No imports.
 */
export function orderReference(orderId: string): string {
  return orderId.replaceAll("-", "").slice(0, 8).toUpperCase();
}

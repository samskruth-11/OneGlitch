// Before a checkout gives up on a saved order: was it paid?
//
// The case (15 Dec 2026): a shopper taps Pay, approves the
// payment in their UPI app, and the page never hears (they closed Razorpay's
// window first, or the tab reloaded). They change the cart or a detail and
// tap Pay again. The saved order no longer matches, so the page would start
// a new checkout key, a new order and a second payment: two charges, and
// nothing in the app refunds one.
//
// So when create_order says the key's saved order doesn't match
// ('checkout_key_reused', naming that order), runCheckout asks this first.
// In order:
//   1. The order has no payments row: Razorpay's window was never opened
//      for it, so nothing can have been paid → "none".
//   2. The row says paid (the webhook has been) → "paid".
//   3. Otherwise ask Razorpay about its order (server/razorpay-payments.ts):
//      money taken → "paid"; a payment started and not finished →
//      "in_progress"; nothing, or only failed tries → "none".
//   4. Anything that can't be read (the database, Razorpay) → "unknown".
// The caller starts a new order only on "none". Pure, with its two calls
// passed in, so every path is tested with fakes.
import type { OrderPaymentsResult } from "./server/razorpay-payments";
import type { PaymentStore } from "./start-payment";

export type EarlierPayment = "none" | "paid" | "in_progress" | "unknown";

export type EarlierPaymentDeps = {
  store: Pick<PaymentStore, "find">;
  fetchOrderPayments(razorpayOrderId: string): Promise<OrderPaymentsResult>;
};

export async function earlierPayment(
  orderId: string,
  { store, fetchOrderPayments }: EarlierPaymentDeps,
): Promise<EarlierPayment> {
  try {
    const row = await store.find(orderId);
    if (!row) return "none";
    if (row.status === "paid") return "paid";
    const asked = await fetchOrderPayments(row.razorpayOrderId);
    return asked.ok ? asked.state : "unknown";
  } catch {
    return "unknown";
  }
}

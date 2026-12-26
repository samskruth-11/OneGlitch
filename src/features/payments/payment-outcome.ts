// Where an order's payment stands, across all its attempts, for a page
// that's waiting on it ("Payment on its way", use-payment-settled.ts).
// Pure, with its database read and Razorpay call passed in.
//
// The order's own status can mislead: the webhook marks the payments row
// "failed" when one attempt fails, though another attempt on the same
// Razorpay order may be authorised and about to be captured. So "failed"
// is only Razorpay's answer that no attempt can still succeed:
//   paid     the database says paid, or Razorpay has a captured payment
//   pending  an attempt could still be captured (authorised, or started in
//            the capture window), or nothing can be said right now
//   failed   Razorpay has the order and nothing on it can be captured
import type { OrderPaymentsResult } from "./server/razorpay-payments";
import type { PaymentRow } from "./start-payment";

export type PaymentOutcome = "paid" | "pending" | "failed";

export type PaymentOutcomeDeps = {
  findPayment(orderId: string): Promise<PaymentRow | null>;
  fetchOrderPayments(row: PaymentRow): Promise<OrderPaymentsResult>;
};

export async function paymentOutcome(
  orderId: string,
  { findPayment, fetchOrderPayments }: PaymentOutcomeDeps,
): Promise<PaymentOutcome> {
  try {
    const row = await findPayment(orderId);
    if (!row) return "pending";
    if (row.status === "paid") return "paid";
    const asked = await fetchOrderPayments(row);
    if (!asked.ok) return "pending";
    if (asked.state === "paid") return "paid";
    return asked.state === "none" ? "failed" : "pending";
  } catch {
    return "pending";
  }
}

// Confirming a payment the moment Razorpay's window says it went through, so
// the page says "Payment successful" only when it's true. Pure, with the
// signature check, the database read and the Razorpay call passed in, so
// every path is tested with fakes.
//
// In order:
//   1. Check the shape of what the browser sent (our order id, Razorpay's
//      order and payment ids, a 64-character hex signature). Anything else
//      is "invalid", and nothing is looked up.
//   2. Check Razorpay's signature (server/payment-signature.ts). It costs no
//      database call, so made-up requests stop here.
//   3. Read the order's payments row: the signed Razorpay order must be the
//      one we created for this order. Otherwise a real signature from
//      another order could confirm this one.
//   4. Ask Razorpay whether the payment has been CAPTURED. The window's
//      success (and its signature) means the bank authorised the payment;
//      Razorpay captures it a moment later, or, rarely, refunds it instead
//      (a late authorisation, razorpay.ts). Until the capture the order
//      isn't paid, so the answer is "not_captured" and the page says the
//      payment is on its way, not that it was received (until 24 Dec 2026
//      a valid signature alone was "confirmed"; the review of 17 Dec found
//      an authorised payment could then still be refunded).
// Only `confirmed: true` lets the page say paid; every other answer, and a
// failed call to this, leaves it saying "on its way" and watching the
// order's status. Nothing is written: the webhook stays the one writer
// that marks the order paid.
import { z } from "zod";
import type { PaymentStatusResult } from "./server/razorpay-payment";
import type { SignedPayment } from "./server/payment-signature";

export const paymentProofSchema = z.object({
  orderId: z.uuid(),
  razorpayOrderId: z.string().regex(/^order_[A-Za-z0-9]+$/),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});

export type PaymentProof = z.infer<typeof paymentProofSchema>;

export type ConfirmPaymentResult =
  | { confirmed: true }
  | {
      confirmed: false;
      reason: "invalid" | "mismatch" | "not_captured" | "unavailable";
    };

export type ConfirmPaymentDeps = {
  signatureMatches(payment: SignedPayment): boolean;
  findPayment(orderId: string): Promise<{ razorpayOrderId: string } | null>;
  paymentStatus(razorpayPaymentId: string): Promise<PaymentStatusResult>;
};

export async function confirmPayment(
  input: unknown,
  { signatureMatches, findPayment, paymentStatus }: ConfirmPaymentDeps,
): Promise<ConfirmPaymentResult> {
  const parsed = paymentProofSchema.safeParse(input);
  if (!parsed.success) return { confirmed: false, reason: "invalid" };
  const { orderId, razorpayOrderId, razorpayPaymentId, signature } =
    parsed.data;

  if (!signatureMatches({ razorpayOrderId, razorpayPaymentId, signature })) {
    return { confirmed: false, reason: "mismatch" };
  }

  let row: { razorpayOrderId: string } | null;
  try {
    row = await findPayment(orderId);
  } catch {
    return { confirmed: false, reason: "unavailable" };
  }
  if (row?.razorpayOrderId !== razorpayOrderId) {
    return { confirmed: false, reason: "mismatch" };
  }

  const payment = await paymentStatus(razorpayPaymentId).catch(
    (): PaymentStatusResult => ({ ok: false }),
  );
  if (!payment.ok) return { confirmed: false, reason: "unavailable" };
  if (payment.razorpayOrderId !== razorpayOrderId) {
    return { confirmed: false, reason: "mismatch" };
  }
  return payment.status === "captured"
    ? { confirmed: true }
    : { confirmed: false, reason: "not_captured" };
}

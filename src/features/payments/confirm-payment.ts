// Confirming a payment the moment Razorpay's window says it went through, so
// the page can truthfully say "Payment successful" instead of "we're
// confirming it". Pure, with the signature check and the database read
// passed in, so every path is tested with fakes.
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
// Nothing is written: the webhook (Step 29) stays the one writer that marks
// the order paid. This only answers "did it go through?" for the page, and
// the webhook still covers a shopper who closes the tab before this runs.
import { z } from "zod";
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
  | { confirmed: false; reason: "invalid" | "mismatch" | "unavailable" };

export type ConfirmPaymentDeps = {
  signatureMatches(payment: SignedPayment): boolean;
  findPayment(orderId: string): Promise<{ razorpayOrderId: string } | null>;
};

export async function confirmPayment(
  input: unknown,
  { signatureMatches, findPayment }: ConfirmPaymentDeps,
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
  return { confirmed: true };
}

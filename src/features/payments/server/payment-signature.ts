import "server-only";

// Razorpay's signature on a successful payment, as its Checkout window hands
// it to the page: the hex HMAC-SHA256 of "<razorpay order id>|<payment id>"
// with the API key secret. Only Razorpay and this server know the secret, so
// a match proves Razorpay took this payment for this Razorpay order; the
// browser can't make one up.
//
// Compared in constant time (timingSafeEqual), so how long a wrong guess
// takes says nothing about how much of it was right. A signature of the
// wrong length is refused before comparing: timingSafeEqual throws on
// buffers of different lengths.
import { createHmac, timingSafeEqual } from "node:crypto";

export type SignedPayment = {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
};

export function paymentSignatureMatches(
  { razorpayOrderId, razorpayPaymentId, signature }: SignedPayment,
  keySecret: string,
): boolean {
  const expected = createHmac("sha256", keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

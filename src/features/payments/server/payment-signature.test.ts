import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { paymentSignatureMatches } = await import("./payment-signature");

// Made-up values for tests only, shaped like Razorpay's.
const secret = "fake-secret-0123456";
const ids = { razorpayOrderId: "order_Fake1", razorpayPaymentId: "pay_Fake1" };

/** Razorpay's formula, written out independently of the code under test. */
const signed = (orderId: string, paymentId: string, key = secret) =>
  createHmac("sha256", key).update(`${orderId}|${paymentId}`).digest("hex");

describe("paymentSignatureMatches", () => {
  it("accepts Razorpay's signature for this order and payment", () => {
    const signature = signed("order_Fake1", "pay_Fake1");
    expect(paymentSignatureMatches({ ...ids, signature }, secret)).toBe(true);
  });

  it("refuses a signature for another payment or another order", () => {
    const otherPayment = signed("order_Fake1", "pay_Other");
    const otherOrder = signed("order_Other", "pay_Fake1");
    expect(
      paymentSignatureMatches({ ...ids, signature: otherPayment }, secret),
    ).toBe(false);
    expect(
      paymentSignatureMatches({ ...ids, signature: otherOrder }, secret),
    ).toBe(false);
  });

  it("refuses a signature made with another secret", () => {
    const signature = signed("order_Fake1", "pay_Fake1", "another-secret-99");
    expect(paymentSignatureMatches({ ...ids, signature }, secret)).toBe(false);
  });

  it("refuses a cut-short or empty signature instead of throwing", () => {
    const signature = signed("order_Fake1", "pay_Fake1").slice(0, 40);
    expect(paymentSignatureMatches({ ...ids, signature }, secret)).toBe(false);
    expect(paymentSignatureMatches({ ...ids, signature: "" }, secret)).toBe(
      false,
    );
  });
});

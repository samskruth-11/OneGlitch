import { describe, expect, it, vi } from "vitest";
import { confirmPayment, type ConfirmPaymentDeps } from "./confirm-payment";

// Made-up values for tests only, shaped like the real ones.
const proof = {
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  razorpayOrderId: "order_Fake1",
  razorpayPaymentId: "pay_Fake1",
  signature: "a".repeat(64),
};

function deps(overrides: Partial<ConfirmPaymentDeps> = {}): ConfirmPaymentDeps {
  return {
    signatureMatches: vi.fn(() => true),
    findPayment: vi.fn(async () => ({ razorpayOrderId: "order_Fake1" })),
    paymentStatus: vi.fn(async () => ({
      ok: true as const,
      status: "captured",
      razorpayOrderId: "order_Fake1",
    })),
    ...overrides,
  };
}

describe("confirmPayment", () => {
  it("confirms a signed, captured payment for this order's Razorpay order", async () => {
    const d = deps();
    await expect(confirmPayment(proof, d)).resolves.toEqual({
      confirmed: true,
    });
    expect(d.signatureMatches).toHaveBeenCalledWith({
      razorpayOrderId: "order_Fake1",
      razorpayPaymentId: "pay_Fake1",
      signature: proof.signature,
    });
    expect(d.findPayment).toHaveBeenCalledWith(proof.orderId);
    expect(d.paymentStatus).toHaveBeenCalledWith("pay_Fake1");
  });

  // Authorised is not paid: Razorpay may still refund it instead.
  it.each(["authorized", "created", "failed", "refunded"])(
    "doesn't confirm a %s payment: it's on its way, not received",
    async (status) => {
      const d = deps({
        paymentStatus: vi.fn(async () => ({
          ok: true as const,
          status,
          razorpayOrderId: "order_Fake1",
        })),
      });
      await expect(confirmPayment(proof, d)).resolves.toEqual({
        confirmed: false,
        reason: "not_captured",
      });
    },
  );

  it("doesn't confirm when Razorpay can't be asked", async () => {
    const d = deps({
      paymentStatus: vi.fn(async () => ({ ok: false as const })),
    });
    await expect(confirmPayment(proof, d)).resolves.toEqual({
      confirmed: false,
      reason: "unavailable",
    });
    const throwing = deps({
      paymentStatus: vi.fn(async () => {
        throw new Error("down");
      }),
    });
    await expect(confirmPayment(proof, throwing)).resolves.toEqual({
      confirmed: false,
      reason: "unavailable",
    });
  });

  it("refuses a captured payment that belongs to another Razorpay order", async () => {
    const d = deps({
      paymentStatus: vi.fn(async () => ({
        ok: true as const,
        status: "captured",
        razorpayOrderId: "order_Other",
      })),
    });
    await expect(confirmPayment(proof, d)).resolves.toEqual({
      confirmed: false,
      reason: "mismatch",
    });
  });

  it.each([
    ["an order id that isn't a uuid", { orderId: "42" }],
    ["a Razorpay order id without order_", { razorpayOrderId: "Fake1" }],
    ["a payment id without pay_", { razorpayPaymentId: "Fake1" }],
    ["a signature that isn't 64 hex characters", { signature: "zz" }],
  ])("refuses %s without checking anything", async (_, change) => {
    const d = deps();
    await expect(confirmPayment({ ...proof, ...change }, d)).resolves.toEqual({
      confirmed: false,
      reason: "invalid",
    });
    expect(d.signatureMatches).not.toHaveBeenCalled();
    expect(d.findPayment).not.toHaveBeenCalled();
  });

  it("refuses a wrong signature without reading the database", async () => {
    const d = deps({ signatureMatches: vi.fn(() => false) });
    await expect(confirmPayment(proof, d)).resolves.toEqual({
      confirmed: false,
      reason: "mismatch",
    });
    expect(d.findPayment).not.toHaveBeenCalled();
  });

  it("refuses a real signature for another order's Razorpay order", async () => {
    const d = deps({
      findPayment: vi.fn(async () => ({ razorpayOrderId: "order_Other" })),
    });
    await expect(confirmPayment(proof, d)).resolves.toEqual({
      confirmed: false,
      reason: "mismatch",
    });
  });

  it("refuses an order with no payment", async () => {
    const d = deps({ findPayment: vi.fn(async () => null) });
    await expect(confirmPayment(proof, d)).resolves.toEqual({
      confirmed: false,
      reason: "mismatch",
    });
  });

  it("says unavailable when the database can't be read", async () => {
    const d = deps({
      findPayment: vi.fn(async () => {
        throw new Error("down");
      }),
    });
    await expect(confirmPayment(proof, d)).resolves.toEqual({
      confirmed: false,
      reason: "unavailable",
    });
  });
});

import { describe, expect, it, vi } from "vitest";
import { paymentOutcome, type PaymentOutcomeDeps } from "./payment-outcome";
import type { PaymentRow } from "./start-payment";

const ORDER = "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f";
const row = (status: PaymentRow["status"]): PaymentRow => ({
  razorpayOrderId: "order_Fake1",
  amountPaise: 12550,
  status,
  captureMinutes: 12,
});

function deps(
  status: PaymentRow["status"] | null,
  asked: Awaited<ReturnType<PaymentOutcomeDeps["fetchOrderPayments"]>>,
): PaymentOutcomeDeps {
  return {
    findPayment: vi.fn(async () => (status ? row(status) : null)),
    fetchOrderPayments: vi.fn(async () => asked),
  };
}

describe("paymentOutcome", () => {
  it("is paid when the database says so, without asking Razorpay", async () => {
    const d = deps("paid", { ok: false });
    expect(await paymentOutcome(ORDER, d)).toBe("paid");
    expect(d.fetchOrderPayments).not.toHaveBeenCalled();
  });

  it("is paid when Razorpay has captured it before the webhook landed", async () => {
    expect(
      await paymentOutcome(
        ORDER,
        deps("created", { ok: true, state: "paid", authorized: false }),
      ),
    ).toBe("paid");
  });

  // The review's case: the first attempt failed (the webhook wrote
  // "failed"), the second is authorised and about to be captured.
  it("isn't failed while another attempt can still be captured", async () => {
    expect(
      await paymentOutcome(
        ORDER,
        deps("failed", { ok: true, state: "in_progress", authorized: true }),
      ),
    ).toBe("pending");
  });

  it("is failed only when Razorpay says nothing on the order can be captured", async () => {
    expect(
      await paymentOutcome(
        ORDER,
        deps("failed", { ok: true, state: "none", authorized: false }),
      ),
    ).toBe("failed");
  });

  it("stays pending when it can't tell (no row, Razorpay down, a throw)", async () => {
    expect(await paymentOutcome(ORDER, deps(null, { ok: false }))).toBe(
      "pending",
    );
    expect(await paymentOutcome(ORDER, deps("failed", { ok: false }))).toBe(
      "pending",
    );
    expect(
      await paymentOutcome(ORDER, {
        findPayment: () => Promise.reject(new Error("down")),
        fetchOrderPayments: vi.fn(),
      }),
    ).toBe("pending");
  });
});

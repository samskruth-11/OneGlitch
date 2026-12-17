import { describe, expect, it, vi } from "vitest";
import { type EarlierPaymentDeps, earlierPayment } from "./earlier-payment";
import type { PaymentRow } from "./start-payment";

const row: PaymentRow = {
  razorpayOrderId: "order_Earlier1",
  amountPaise: 10000,
  status: "created",
};

function deps(found: PaymentRow | null): EarlierPaymentDeps {
  return {
    store: { find: vi.fn(async () => found) },
    fetchOrderPayments: vi.fn(async () => ({
      ok: true as const,
      state: "none" as const,
    })),
  };
}

describe("earlierPayment", () => {
  it("says none, without asking Razorpay, when the payment never started", async () => {
    const d = deps(null);
    expect(await earlierPayment("o-1", d)).toBe("none");
    expect(d.store.find).toHaveBeenCalledWith("o-1");
    expect(d.fetchOrderPayments).not.toHaveBeenCalled();
  });

  it("says paid, without asking Razorpay, when our row already says so", async () => {
    const d = deps({ ...row, status: "paid" });
    expect(await earlierPayment("o-1", d)).toBe("paid");
    expect(d.fetchOrderPayments).not.toHaveBeenCalled();
  });

  // "failed" too: a later try on the same Razorpay order may have worked.
  it.each(["created", "failed"] as const)(
    "asks Razorpay about its order when our row says %s",
    async (status) => {
      for (const state of ["paid", "in_progress", "none"] as const) {
        const d = deps({ ...row, status });
        vi.mocked(d.fetchOrderPayments).mockResolvedValue({ ok: true, state });
        expect(await earlierPayment("o-1", d)).toBe(state);
        expect(d.fetchOrderPayments).toHaveBeenCalledWith("order_Earlier1");
      }
    },
  );

  it("says unknown when Razorpay can't be asked", async () => {
    const d = deps(row);
    vi.mocked(d.fetchOrderPayments).mockResolvedValue({ ok: false });
    expect(await earlierPayment("o-1", d)).toBe("unknown");
  });

  it("says unknown, and doesn't throw, when the database can't be read", async () => {
    const d = deps(row);
    vi.mocked(d.store.find).mockRejectedValue(new Error("db down"));
    expect(await earlierPayment("o-1", d)).toBe("unknown");
  });
});

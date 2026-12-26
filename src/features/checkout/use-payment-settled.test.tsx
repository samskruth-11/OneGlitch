import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderStatus } from "@/features/orders/order-status";
import type { PaymentOutcome } from "@/features/payments/payment-outcome";
import { settledAs, usePaymentSettled } from "./use-payment-settled";

vi.mock("@/features/payments/server/payment-outcome-action", () => ({
  paymentOutcomeAction: vi.fn(),
}));

const ORDER = {
  viewToken: "0123456789abcdef0123456789abcdef",
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
};
const status = (payment: OrderStatus["payment"]): OrderStatus => ({
  orderId: ORDER.orderId,
  shop: { slug: "kesari-oven", name: "Kesari Oven" },
  placedAt: "2026-12-24T10:00:00+05:30",
  totalPaise: 12550,
  payment,
  delivery: "placed",
  updatedAt: "2026-12-24T10:00:00+05:30",
  lines: [],
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Answers one per call, the last one repeated. */
function seq<T>(answers: (T | Error)[]) {
  return vi.fn(async () => {
    const next = answers.length > 1 ? answers.shift()! : answers[0]!;
    if (next instanceof Error) throw next;
    return next;
  });
}

function deps(
  database: (OrderStatus | Error)[],
  razorpay: (PaymentOutcome | Error)[] = ["pending"],
) {
  return {
    fetchStatus: seq(database),
    askOutcome: seq(razorpay),
    pollMs: 1000,
    giveUpMs: 30_000,
  };
}

describe("settledAs", () => {
  it.each([
    ["paid", null, "paid"],
    ["created", "paid", "paid"],
    // One attempt failed in the database; another can still be captured.
    ["failed", "pending", null],
    ["failed", null, null],
    ["failed", "failed", "failed"],
    ["created", null, null],
  ] as const)("database %s, Razorpay %s → %s", (database, razorpay, how) => {
    expect(settledAs(database, razorpay)).toBe(how);
  });
});

describe("usePaymentSettled", () => {
  it("reads the order until its payment is paid, then stops", async () => {
    const d = deps([status("created"), new Error("offline"), status("paid")]);
    const onSettled = vi.fn();
    renderHook(() => usePaymentSettled(ORDER, onSettled, d));

    await vi.advanceTimersByTimeAsync(3000);
    expect(onSettled).toHaveBeenCalledExactlyOnceWith("paid");
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.fetchStatus).toHaveBeenCalledTimes(3);
    expect(d.askOutcome).not.toHaveBeenCalled();
  });

  // The review's case: the first attempt failed (the webhook wrote
  // "failed"), the second is authorised, Razorpay captures it after.
  it("doesn't say failed on the database's word while another attempt can succeed", async () => {
    const d = deps(
      [status("failed"), status("failed"), status("paid")],
      ["pending"],
    );
    const onSettled = vi.fn();
    renderHook(() => usePaymentSettled(ORDER, onSettled, d));

    await vi.advanceTimersByTimeAsync(2000);
    expect(d.askOutcome).toHaveBeenCalledWith(ORDER.orderId);
    expect(onSettled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onSettled).toHaveBeenCalledExactlyOnceWith("paid");
  });

  it("says failed only when Razorpay says nothing can be captured", async () => {
    const d = deps([status("failed")], ["failed"]);
    const onSettled = vi.fn();
    renderHook(() => usePaymentSettled(ORDER, onSettled, d));

    await vi.advanceTimersByTimeAsync(1000);
    expect(onSettled).toHaveBeenCalledWith("failed");
  });

  it("asks Razorpay now and then when the webhook is late", async () => {
    const d = deps([status("created")], ["pending", "paid"]);
    const onSettled = vi.fn();
    renderHook(() => usePaymentSettled(ORDER, onSettled, d));

    await vi.advanceTimersByTimeAsync(5000);
    expect(d.askOutcome).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5000);
    expect(onSettled).toHaveBeenCalledWith("paid");
  });

  it("gives up after its time, asking Razorpay a last time", async () => {
    const d = deps([status("created")], ["pending"]);
    const onSettled = vi.fn();
    renderHook(() => usePaymentSettled(ORDER, onSettled, d));

    await vi.advanceTimersByTimeAsync(60_000);
    expect(onSettled).not.toHaveBeenCalled();
    expect(d.fetchStatus.mock.calls.length).toBeLessThanOrEqual(31);
  });

  it("does nothing without an order, and stops when it's taken away", async () => {
    const d = deps([status("created")]);
    const { rerender } = renderHook(
      ({ order }) => usePaymentSettled(order, vi.fn(), d),
      { initialProps: { order: null as typeof ORDER | null } },
    );
    await vi.advanceTimersByTimeAsync(3000);
    expect(d.fetchStatus).not.toHaveBeenCalled();

    rerender({ order: ORDER });
    await vi.advanceTimersByTimeAsync(1000);
    rerender({ order: null });
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.fetchStatus).toHaveBeenCalledOnce();
  });
});

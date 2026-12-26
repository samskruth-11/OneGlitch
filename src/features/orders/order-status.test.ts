import { describe, expect, it } from "vitest";
import {
  type OrderStatus,
  orderProgress,
  orderStatusSchema,
  viewTokenSchema,
} from "./order-status";

// As order_status(view_token) returns it (supabase/tests/order_status.checks.sql).
const row = {
  orderId: "6dc4f3a6-a583-4a20-aad5-dd05c0c19383",
  shop: { slug: "kesari-oven", name: "Kesari Oven" },
  placedAt: "2026-12-11T14:57:27.685985+00:00",
  totalPaise: 13000,
  payment: "created",
  delivery: "placed",
  refund: null,
  updatedAt: "2026-12-11T14:57:27.685985+00:00",
  lines: [
    { name: { en: "Milk bread", kn: "ಹಾಲು ಬ್ರೆಡ್" }, quantity: 2 },
    { name: { en: "Toor dal" }, quantity: 1 },
  ],
};

const status = (patch: Partial<OrderStatus>): OrderStatus => ({
  ...orderStatusSchema.parse(row),
  ...patch,
});

const doneSteps = (s: OrderStatus) => {
  const p = orderProgress(s);
  return p.kind === "progress"
    ? p.steps.filter((x) => x.done).map((x) => x.step)
    : p.kind;
};

describe("orderStatusSchema", () => {
  it("reads the database's answer, microsecond timestamps included", () => {
    expect(orderStatusSchema.safeParse(row).success).toBe(true);
  });

  it("accepts an order whose payment never started", () => {
    expect(orderStatusSchema.safeParse({ ...row, payment: null }).success).toBe(
      true,
    );
  });

  it("refuses a status the app doesn't know", () => {
    expect(
      orderStatusSchema.safeParse({ ...row, delivery: "lost" }).success,
    ).toBe(false);
  });
});

describe("viewTokenSchema", () => {
  it("takes 32 lowercase hex characters only", () => {
    expect(
      viewTokenSchema.safeParse("0123456789abcdef".repeat(2)).success,
    ).toBe(true);
    for (const bad of ["", "abc", "0123456789ABCDEF".repeat(2), "../x"]) {
      expect(viewTokenSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("orderProgress", () => {
  it("says the payment is being confirmed while it isn't paid yet", () => {
    const p = orderProgress(status({ payment: "created" }));
    expect(p).toMatchObject({
      kind: "progress",
      current: "placed",
      confirmingPayment: true,
    });
    expect(doneSteps(status({ payment: null }))).toEqual(["placed"]);
  });

  it("is at 'paid' once paid, before the shop confirms", () => {
    const p = orderProgress(status({ payment: "paid" }));
    expect(p).toMatchObject({ current: "paid", confirmingPayment: false });
    expect(doneSteps(status({ payment: "paid" }))).toEqual(["placed", "paid"]);
  });

  it("follows the delivery through every step", () => {
    expect(
      doneSteps(status({ payment: "paid", delivery: "out_for_delivery" })),
    ).toEqual(["placed", "paid", "confirmed", "packed", "out_for_delivery"]);
    expect(
      orderProgress(status({ payment: "paid", delivery: "delivered" })),
    ).toMatchObject({ current: "delivered" });
  });

  it("lists all six steps in order, done or not", () => {
    const p = orderProgress(status({ payment: "paid" }));
    expect(p.kind === "progress" && p.steps.map((s) => s.step)).toEqual([
      "placed",
      "paid",
      "confirmed",
      "packed",
      "out_for_delivery",
      "delivered",
    ]);
  });

  it("is cancelled when the shop cancels, paid or not", () => {
    expect(orderProgress(status({ delivery: "cancelled" }))).toEqual({
      kind: "cancelled",
    });
    expect(
      orderProgress(status({ payment: "paid", delivery: "cancelled" })),
    ).toEqual({ kind: "cancelled" });
  });

  it("says why a cancelled order's payment was refunded", () => {
    const cancelled = { payment: "paid", delivery: "cancelled" } as const;
    expect(
      orderProgress(status({ ...cancelled, refund: "cancelled" })),
    ).toEqual({ kind: "refunded" });
    expect(orderProgress(status({ ...cancelled, refund: "replaced" }))).toEqual(
      { kind: "replaced" },
    );
    expect(orderProgress(status({ ...cancelled, refund: null }))).toEqual({
      kind: "cancelled",
    });
  });

  it("reads a refund reason from the server, and none as not refunded", () => {
    const parse = (refund: unknown) =>
      orderStatusSchema.parse({ ...row, refund }).refund;
    expect(parse("replaced")).toBe("replaced");
    expect(parse(null)).toBeNull();
    // An answer from before the column: the key is missing.
    expect(
      orderStatusSchema.parse({ ...row, refund: undefined }).refund,
    ).toBeUndefined();
    expect(() => parse("lost")).toThrow();
  });

  it("says the payment failed only while the shop hasn't moved the order", () => {
    expect(orderProgress(status({ payment: "failed" }))).toEqual({
      kind: "payment_failed",
    });
    expect(
      orderProgress(status({ payment: "failed", delivery: "confirmed" })),
    ).toMatchObject({ kind: "progress", current: "confirmed" });
  });
});

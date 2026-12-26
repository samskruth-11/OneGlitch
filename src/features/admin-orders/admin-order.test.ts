import { describe, expect, it } from "vitest";
import { moveRefusal, toAdminOrder } from "./admin-order";

const row = {
  id: "8b1f7c56-3c1e-4d8a-9a51-2f4b0c9d1e23",
  created_at: "2026-12-12T05:30:00+00:00",
  customer_name: "Asha Rao",
  customer_phone: "9876543210",
  // Not asked for any more; if a row ever carries it, it's
  // dropped: the expected order below has no email.
  customer_email: "asha@example.com",
  total_paise: 13000,
  deliveries: {
    status: "packed",
    address: "12, 2nd Cross, Vidyanagar, Hubballi",
    updated_at: "2026-12-12T06:00:00+00:00",
  },
  paid_at: "2026-12-12T05:31:00+00:00",
  // One payment per order: PostgREST embeds it as an object (seen live).
  payments: { refund_reason: null },
  order_items: [
    { product_name: { en: "Toor dal" }, qty: 1, unit_price_paise: 5000 },
    {
      product_name: { en: "Milk bread", kn: "ಹಾಲು ಬ್ರೆಡ್" },
      qty: 2,
      unit_price_paise: 4000,
    },
  ],
};

describe("toAdminOrder", () => {
  it("turns a row into what the board shows, lines by name", () => {
    expect(toAdminOrder(row)).toEqual({
      id: row.id,
      placedAt: "2026-12-12T05:30:00+00:00",
      paidAt: "2026-12-12T05:31:00+00:00",
      customer: { name: "Asha Rao", phone: "9876543210" },
      address: "12, 2nd Cross, Vidyanagar, Hubballi",
      status: "packed",
      statusChangedAt: "2026-12-12T06:00:00+00:00",
      refund: null,
      totalPaise: 13000,
      lines: [
        { name: { en: "Milk bread", kn: "ಹಾಲು ಬ್ರೆಡ್" }, quantity: 2 },
        { name: { en: "Toor dal" }, quantity: 1 },
      ],
    });
  });

  it("says why a payment was refunded, however the payment is embedded", () => {
    for (const payments of [
      { refund_reason: "replaced" },
      [{ refund_reason: "replaced" }],
    ]) {
      expect(toAdminOrder({ ...row, payments }).refund).toBe("replaced");
    }
    expect(
      toAdminOrder({ ...row, payments: { refund_reason: "cancelled" } }).refund,
    ).toBe("cancelled");
    // No payment visible (or none at all): nothing refunded to say.
    expect(toAdminOrder({ ...row, payments: null }).refund).toBeNull();
    expect(toAdminOrder({ ...row, payments: [] }).refund).toBeNull();
    // A reason the board doesn't know fails loudly, not as a blank.
    expect(() =>
      toAdminOrder({ ...row, payments: { refund_reason: "lost" } }),
    ).toThrow();
  });

  it("accepts the delivery as a one-row list too", () => {
    expect(toAdminOrder({ ...row, deliveries: [row.deliveries] }).status).toBe(
      "packed",
    );
  });

  it("fails loudly on a row of the wrong shape", () => {
    expect(() => toAdminOrder({ ...row, deliveries: [] })).toThrow();
    // The paid time is part of every row the board reads.
    expect(() => toAdminOrder({ ...row, paid_at: undefined })).toThrow();
    expect(() =>
      toAdminOrder({
        ...row,
        deliveries: { ...row.deliveries, status: "lost" },
      }),
    ).toThrow();
    expect(() => toAdminOrder({ ...row, total_paise: "130" })).toThrow();
  });
});

describe("moveRefusal", () => {
  it.each([
    [{ code: "P0001", hint: "delivery_move_not_allowed" }, "not-allowed"],
    [{ code: "P0001", hint: "delivery_not_paid" }, "not-paid"],
    [{ code: "PGRST116", hint: null }, "stale"],
    [{ code: "42501" }, "failed"],
    [{}, "failed"],
  ] as const)("%o → %s", (error, reason) => {
    expect(moveRefusal(error)).toBe(reason);
  });
});

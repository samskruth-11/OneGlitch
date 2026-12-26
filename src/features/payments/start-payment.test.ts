import { describe, expect, it, vi } from "vitest";
import {
  type PaymentRow,
  type PaymentStore,
  startPayment,
} from "./start-payment";

const order = {
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  totalPaise: 12550,
};

/** A payments table in memory, one row per order, like the real one. */
function fakeStore(rows = new Map<string, PaymentRow>()) {
  const store = {
    find: vi.fn(async (orderId: string) => rows.get(orderId) ?? null),
    save: vi.fn(async (row: Parameters<PaymentStore["save"]>[0]) => {
      if (!rows.has(row.orderId)) {
        rows.set(row.orderId, {
          razorpayOrderId: row.razorpayOrderId,
          amountPaise: row.amountPaise,
          status: "created",
          captureMinutes: row.captureMinutes,
        });
      }
    }),
  } satisfies PaymentStore;
  return { store, rows };
}

const razorpayOk = (id = "order_Fake1") =>
  vi.fn(async ({ amountPaise }: { amountPaise: number }) => ({
    ok: true as const,
    order: { id, amountPaise, captureMinutes: 12 },
  }));

describe("startPayment", () => {
  it("creates a Razorpay order for the order's own total and saves it", async () => {
    const { store, rows } = fakeStore();
    const createRazorpayOrder = razorpayOk();

    expect(await startPayment(order, { store, createRazorpayOrder })).toEqual({
      kind: "pay",
      razorpayOrderId: "order_Fake1",
      amountPaise: 12550,
      // Saved with the order, so its payments are judged by that window.
      captureMinutes: 12,
    });
    expect(createRazorpayOrder).toHaveBeenCalledWith({
      amountPaise: 12550,
      receipt: order.orderId,
    });
    expect(rows.get(order.orderId)?.razorpayOrderId).toBe("order_Fake1");
  });

  it("reuses the saved Razorpay order on a retry, without asking Razorpay", async () => {
    const { store } = fakeStore(
      new Map([
        [
          order.orderId,
          {
            razorpayOrderId: "order_Saved",
            amountPaise: 12550,
            status: "failed",
            captureMinutes: null,
          },
        ],
      ]),
    );
    const createRazorpayOrder = razorpayOk();

    expect(await startPayment(order, { store, createRazorpayOrder })).toEqual({
      kind: "pay",
      razorpayOrderId: "order_Saved",
      amountPaise: 12550,
      captureMinutes: null,
    });
    expect(createRazorpayOrder).not.toHaveBeenCalled();
  });

  it("says so when the order is already paid", async () => {
    const { store } = fakeStore(
      new Map([
        [
          order.orderId,
          {
            razorpayOrderId: "order_Saved",
            amountPaise: 12550,
            status: "paid",
            captureMinutes: 12,
          },
        ],
      ]),
    );

    expect(
      await startPayment(order, { store, createRazorpayOrder: razorpayOk() }),
    ).toEqual({ kind: "paid" });
  });

  it("uses the row another tap saved first", async () => {
    const { store, rows } = fakeStore();
    // While this tap waits for Razorpay, another one saves its row.
    const createRazorpayOrder = vi.fn(async () => {
      rows.set(order.orderId, {
        razorpayOrderId: "order_OtherTap",
        amountPaise: 12550,
        status: "created",
        captureMinutes: 12,
      });
      return {
        ok: true as const,
        order: { id: "order_Mine", amountPaise: 12550, captureMinutes: 12 },
      };
    });

    expect(await startPayment(order, { store, createRazorpayOrder })).toEqual({
      kind: "pay",
      razorpayOrderId: "order_OtherTap",
      amountPaise: 12550,
      captureMinutes: 12,
    });
  });

  it("falls back to the saved row when Razorpay refuses a second order", async () => {
    const { store, rows } = fakeStore();
    const createRazorpayOrder = vi.fn(async () => {
      rows.set(order.orderId, {
        razorpayOrderId: "order_OtherTap",
        amountPaise: 12550,
        status: "created",
        captureMinutes: 12,
      });
      return { ok: false as const, reason: "rejected" as const };
    });

    expect(await startPayment(order, { store, createRazorpayOrder })).toEqual(
      expect.objectContaining({ razorpayOrderId: "order_OtherTap" }),
    );
  });

  it.each([
    [
      "Razorpay refuses and nothing is saved",
      { ok: false, reason: "rejected" },
    ],
    ["Razorpay doesn't answer", { ok: false, reason: "unavailable" }],
  ] as const)("is unavailable when %s", async (_, answer) => {
    const { store } = fakeStore();
    expect(
      await startPayment(order, {
        store,
        createRazorpayOrder: async () => answer,
      }),
    ).toEqual({ kind: "unavailable" });
  });

  it("never pays against a saved amount that differs from the order's total", async () => {
    const { store } = fakeStore(
      new Map([
        [
          order.orderId,
          {
            razorpayOrderId: "order_Odd",
            amountPaise: 100,
            status: "created",
            captureMinutes: 12,
          },
        ],
      ]),
    );
    expect(
      await startPayment(order, { store, createRazorpayOrder: razorpayOk() }),
    ).toEqual({ kind: "unavailable" });
  });

  it("is unavailable when the database fails", async () => {
    const store: PaymentStore = {
      find: () => Promise.reject(new Error("db down")),
      save: async () => {},
    };
    expect(
      await startPayment(order, { store, createRazorpayOrder: razorpayOk() }),
    ).toEqual({ kind: "unavailable" });
  });
});

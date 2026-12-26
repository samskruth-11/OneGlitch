import { describe, expect, it, vi } from "vitest";
import type { OrderPaymentsResult } from "@/features/payments/server/razorpay-payments";
import type { PaymentStore } from "@/features/payments/start-payment";
import type { OrderDatabase, PlaceOutcome } from "./place-order";
import {
  type CheckoutDeps,
  PAYMENT_WINDOW_SECONDS,
  runCheckout,
} from "./run-checkout";

const PAV = "11111111-1111-4111-8111-111111111111";
const ORDER = "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f";
const NEXT_ORDER = "1c8d3a5f-0b62-4d2f-9a8e-3b7c4d5e6f70";
const EARLIER = "8b1f7c56-3c1e-4d8a-9a51-2f4b0c9d1e23";
const WINDOW = "9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a";

const request = {
  checkoutKey: "3b241101-e2bb-4255-8caf-4136c566a962",
  shop: "kesari-oven",
  customer: {
    name: "Asha Rao",
    phone: "9876543210",
    email: "asha@example.com",
    house: "12",
    street: "MG Road",
    landmark: "",
    pinCode: "580021",
  },
  lines: [{ productId: PAV, quantity: 2 }],
  shownTotalPaise: 8000,
  acceptedQuote: null,
};
const order = { orderId: ORDER, viewToken: "a".repeat(32), totalPaise: 8000 };

const outcome = (change: Partial<PlaceOutcome>): PlaceOutcome => ({
  outcome: "placed",
  orderId: ORDER,
  viewToken: order.viewToken,
  totalPaise: 8000,
  razorpayOrderId: null,
  samePhone: true,
  ownCart: true,
  captureMinutes: null,
  ...change,
});
/** place_order's answers, one per call, the last one repeated. */
function answers(...rows: PlaceOutcome[]) {
  const fn = vi.fn<OrderDatabase["placeOrder"]>();
  for (const row of rows)
    fn.mockResolvedValueOnce({ outcome: row, refusal: null });
  fn.mockResolvedValue({ outcome: rows.at(-1)!, refusal: null });
  return fn;
}

/** The earlier order this cart had, and what it holds. */
const earlier = {
  viewToken: "b".repeat(32),
  lines: [{ productId: PAV, quantity: 2 }],
};

function deps(orders: Partial<OrderDatabase> = {}) {
  const store: PaymentStore = {
    find: vi.fn(async () => null),
    save: vi.fn(async () => {}),
  };
  // After saving, the row reads back.
  vi.mocked(store.save).mockImplementation(async (row) => {
    vi.mocked(store.find).mockResolvedValue({
      razorpayOrderId: row.razorpayOrderId,
      amountPaise: row.amountPaise,
      status: "created",
      captureMinutes: row.captureMinutes,
    });
  });
  return {
    orders: {
      allowCheckout: vi.fn(async () => true),
      placeOrder: answers(outcome({})),
      findOrder: vi.fn(async () => earlier),
      closeCheckout: vi.fn(async () => true),
      openPaymentWindow: vi.fn(async (): Promise<string | null> => WINDOW),
      ...orders,
    } satisfies OrderDatabase,
    payments: {
      store,
      createRazorpayOrder: vi.fn(async () => ({
        ok: true as const,
        order: { id: "order_Fake1", amountPaise: 8000, captureMinutes: 12 },
      })),
      fetchOrderPayments: vi.fn(async (): Promise<OrderPaymentsResult> => ({
        ok: true,
        state: "none",
        authorized: false,
      })),
      keyId: "rzp_test_FakeKey0123",
    },
  };
}

const reconcile = (samePhone = true, ownCart = true) =>
  outcome({
    outcome: "reconcile",
    orderId: EARLIER,
    viewToken: null,
    totalPaise: null,
    razorpayOrderId: "order_Earlier1",
    samePhone,
    ownCart,
    captureMinutes: 12,
  });

describe("runCheckout", () => {
  it("refuses before saving anything when this server has no Razorpay keys", async () => {
    const d = deps();
    expect(await runCheckout(request, null, { ...d, payments: null })).toEqual({
      ok: false,
      reason: "payment_unavailable",
    });
    expect(d.orders.placeOrder).not.toHaveBeenCalled();
  });

  it("opens a payment window on the cart's order, for the window's time", async () => {
    const d = deps();

    expect(await runCheckout(request, "203.0.113.7", d)).toEqual({
      ok: true,
      order,
      payment: {
        kind: "pay",
        keyId: "rzp_test_FakeKey0123",
        razorpayOrderId: "order_Fake1",
        amountPaise: 8000,
        windowId: WINDOW,
        windowSeconds: PAYMENT_WINDOW_SECONDS,
      },
    });
    expect(d.orders.allowCheckout).toHaveBeenCalledOnce();
    expect(d.orders.openPaymentWindow).toHaveBeenCalledWith(ORDER, 600);
  });

  it("says paid for an order already paid, with no window and no total check", async () => {
    const d = deps({ placeOrder: answers(outcome({ outcome: "paid" })) });
    expect(
      await runCheckout({ ...request, shownTotalPaise: 1 }, null, d),
    ).toEqual({ ok: true, order, payment: { kind: "paid" } });
    expect(d.orders.openPaymentWindow).not.toHaveBeenCalled();
  });

  it("passes a refusal through", async () => {
    const d = deps({
      placeOrder: vi.fn(async () => ({
        outcome: null,
        refusal: { message: "sold_out", details: PAV },
      })),
    });
    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "sold_out",
      productIds: [PAV],
    });
  });

  describe("the total the shopper saw", () => {
    it("charges nothing when the order's total isn't the one on the button", async () => {
      const d = deps();
      expect(
        await runCheckout({ ...request, shownTotalPaise: 7000 }, null, d),
      ).toEqual({
        ok: false,
        reason: "total_changed",
        totalPaise: 8000,
        quote: ORDER,
      });
      expect(d.payments.createRazorpayOrder).not.toHaveBeenCalled();
      expect(d.orders.openPaymentWindow).not.toHaveBeenCalled();
    });

    it("goes ahead once the shopper accepts THIS order's total", async () => {
      const d = deps();
      expect(
        await runCheckout(
          { ...request, shownTotalPaise: 7000, acceptedQuote: ORDER },
          null,
          d,
        ),
      ).toMatchObject({
        ok: true,
        payment: { kind: "pay", amountPaise: 8000 },
      });
    });

    // The review's case: a warning for cart A, then cart B whose order
    // happens to have the same total. An old quote is another order's.
    it("warns again for another order, even with the same number", async () => {
      const d = deps({
        placeOrder: answers(outcome({ orderId: NEXT_ORDER })),
      });
      expect(
        await runCheckout(
          { ...request, shownTotalPaise: 7000, acceptedQuote: ORDER },
          null,
          d,
        ),
      ).toEqual({
        ok: false,
        reason: "total_changed",
        totalPaise: 8000,
        quote: NEXT_ORDER,
      });
    });
  });

  describe("before replacing an earlier order", () => {
    it("waits while Razorpay has a payment that could still be captured", async () => {
      const d = deps({ placeOrder: answers(reconcile()) });
      d.payments.fetchOrderPayments.mockResolvedValue({
        ok: true,
        state: "in_progress",
        authorized: false,
      });

      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_in_progress",
      });
      // Judged by the capture window its Razorpay order was made with.
      expect(d.payments.fetchOrderPayments).toHaveBeenCalledWith(
        "order_Earlier1",
        12,
      );
      expect(d.orders.closeCheckout).not.toHaveBeenCalled();
    });

    it("closes it once Razorpay says nothing can land, then places the new order", async () => {
      const d = deps({ placeOrder: answers(reconcile(), outcome({})) });

      expect(await runCheckout(request, null, d)).toMatchObject({
        ok: true,
        payment: { kind: "pay", windowId: WINDOW },
      });
      expect(d.orders.closeCheckout).toHaveBeenCalledWith(EARLIER);
      expect(d.orders.placeOrder).toHaveBeenCalledTimes(2);
      // One rate-limit try for one tap.
      expect(d.orders.allowCheckout).toHaveBeenCalledOnce();
    });

    it("fails closed when Razorpay can't be asked", async () => {
      const d = deps({ placeOrder: answers(reconcile()) });
      d.payments.fetchOrderPayments.mockResolvedValue({ ok: false });

      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_unavailable",
      });
      expect(d.orders.closeCheckout).not.toHaveBeenCalled();
    });

    it("waits when a window was opened on it meanwhile (the close is refused)", async () => {
      const d = deps({
        placeOrder: answers(reconcile()),
        closeCheckout: vi.fn(async () => false),
      });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_in_progress",
      });
    });

    it("shows the earlier order, paid, to the same phone: its page and items", async () => {
      const d = deps({ placeOrder: answers(reconcile(true)) });
      d.payments.fetchOrderPayments.mockResolvedValue({
        ok: true,
        authorized: false,
        state: "paid",
      });

      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "already_paid",
        ...earlier,
      });
      // Not closed: if this answer is lost, the next tap hears it again
      // instead of placing a second order for the whole cart.
      expect(d.orders.closeCheckout).not.toHaveBeenCalled();
      expect(d.payments.createRazorpayOrder).not.toHaveBeenCalled();
    });

    // The review's case: the answer is lost (the next tap comes with the
    // same key), or the lookup of the paid order fails.
    it("says paid again on the next tap, never a second order", async () => {
      const d = deps({ placeOrder: answers(reconcile(true)) });
      d.payments.fetchOrderPayments.mockResolvedValue({
        ok: true,
        authorized: false,
        state: "paid",
      });
      vi.mocked(d.orders.findOrder).mockRejectedValueOnce(new Error("down"));

      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_unavailable",
      });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "already_paid",
        ...earlier,
      });
      expect(d.orders.closeCheckout).not.toHaveBeenCalled();
      expect(d.payments.createRazorpayOrder).not.toHaveBeenCalled();
      expect(d.orders.openPaymentWindow).not.toHaveBeenCalled();
    });

    // A shared device, someone else's details. They learn only that
    // the cart's earlier order was paid, never its page or its items.
    it("gives another phone nothing about a paid earlier order", async () => {
      const d = deps({ placeOrder: answers(reconcile(false)) });
      d.payments.fetchOrderPayments.mockResolvedValue({
        ok: true,
        authorized: false,
        state: "paid",
      });

      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "paid_earlier",
      });
      expect(d.orders.findOrder).not.toHaveBeenCalled();
    });

    // Another cart's order for the same phone (another device, or a tab
    // with a second key): a phone number is easy to know, so nothing about
    // that order is ever answered.
    it.each([
      ["authorised", "in_progress", true],
      ["started", "in_progress", false],
    ] as const)(
      "says only 'busy' about another cart's %s payment, and closes nothing",
      async (_, state, authorized) => {
        const d = deps({ placeOrder: answers(reconcile(true, false)) });
        d.payments.fetchOrderPayments.mockResolvedValue({
          ok: true,
          state,
          authorized,
        });
        expect(await runCheckout(request, null, d)).toEqual({
          ok: false,
          reason: "phone_busy",
        });
        expect(d.orders.findOrder).not.toHaveBeenCalled();
        expect(d.orders.closeCheckout).not.toHaveBeenCalled();
      },
    );

    // The second review's case: the shopper paid, the page started a new
    // key, so their next order counts as "another cart"; Razorpay has
    // captured the last one but the webhook hasn't landed (or never will).
    // That order can take no more money: go past it, don't wait for it.
    it("goes past another cart's captured order, without closing it or waiting", async () => {
      const d = deps({
        placeOrder: answers(reconcile(true, false), outcome({})),
      });
      d.payments.fetchOrderPayments.mockResolvedValueOnce({
        ok: true,
        state: "paid",
        authorized: false,
      });

      expect(await runCheckout(request, null, d)).toMatchObject({
        ok: true,
        payment: { kind: "pay" },
      });
      expect(d.orders.placeOrder).toHaveBeenLastCalledWith(expect.anything(), [
        EARLIER,
      ]);
      expect(d.orders.closeCheckout).not.toHaveBeenCalled();
      expect(d.orders.findOrder).not.toHaveBeenCalled();
    });

    it("closes another cart's order nothing can land on, then places this one", async () => {
      const d = deps({
        placeOrder: answers(reconcile(true, false), outcome({})),
      });
      expect(await runCheckout(request, null, d)).toMatchObject({
        ok: true,
        payment: { kind: "pay" },
      });
      expect(d.orders.closeCheckout).toHaveBeenCalledWith(EARLIER);
    });

    it("says busy, with nothing else, when the database finds another cart's window open", async () => {
      const d = deps({
        placeOrder: answers(outcome({ outcome: "phone_busy", ownCart: false })),
      });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "phone_busy",
      });
    });

    it("does the same when the database already knows it was paid", async () => {
      const same = deps({
        placeOrder: answers(
          outcome({
            outcome: "already_paid",
            orderId: EARLIER,
            totalPaise: null,
          }),
        ),
      });
      expect(await runCheckout(request, null, same)).toEqual({
        ok: false,
        reason: "already_paid",
        ...earlier,
      });

      const other = deps({
        placeOrder: answers(
          outcome({
            outcome: "already_paid",
            orderId: EARLIER,
            viewToken: null,
            samePhone: false,
          }),
        ),
      });
      expect(await runCheckout(request, null, other)).toEqual({
        ok: false,
        reason: "paid_earlier",
      });
      expect(other.orders.findOrder).not.toHaveBeenCalled();
    });

    it("says in progress while a window is open on it (the database's answer)", async () => {
      const d = deps({
        placeOrder: answers(outcome({ outcome: "in_progress" })),
      });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_in_progress",
      });
      expect(d.payments.fetchOrderPayments).not.toHaveBeenCalled();
    });
  });

  describe("the same order again: authorised is not paid", () => {
    const resumed = () => answers(outcome({ outcome: "resumed" }));

    it("waits while a payment is authorised and not captured yet", async () => {
      const d = deps({ placeOrder: resumed() });
      d.payments.fetchOrderPayments.mockResolvedValue({
        ok: true,
        state: "in_progress",
        authorized: true,
      });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_in_progress",
      });
      expect(d.orders.openPaymentWindow).not.toHaveBeenCalled();
    });

    it("says paid once Razorpay has captured it, before the webhook lands", async () => {
      const d = deps({ placeOrder: resumed() });
      d.payments.fetchOrderPayments.mockResolvedValue({
        ok: true,
        state: "paid",
        authorized: false,
      });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: true,
        order,
        payment: { kind: "paid" },
      });
    });

    it("opens the window again after a failed try (Razorpay takes another)", async () => {
      const d = deps({ placeOrder: resumed() });
      d.payments.fetchOrderPayments.mockResolvedValue({
        ok: true,
        state: "in_progress",
        authorized: false,
      });
      expect(await runCheckout(request, null, d)).toMatchObject({
        ok: true,
        payment: { kind: "pay" },
      });
    });

    it("fails closed when Razorpay can't be asked", async () => {
      const d = deps({ placeOrder: resumed() });
      d.payments.fetchOrderPayments.mockResolvedValue({ ok: false });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_unavailable",
      });
    });

    it("doesn't ask Razorpay about a new order", async () => {
      const d = deps();
      await runCheckout(request, null, d);
      expect(d.payments.fetchOrderPayments).not.toHaveBeenCalled();
    });
  });

  describe("the payment window", () => {
    // Another tab replaced (or paid) the order between place_order and the
    // window: start again rather than open a window on a closed order.
    it("asks again when the order was closed before its window opened", async () => {
      const d = deps({
        placeOrder: answers(outcome({}), outcome({ orderId: NEXT_ORDER })),
      });
      vi.mocked(d.orders.openPaymentWindow)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(WINDOW);

      expect(await runCheckout(request, null, d)).toMatchObject({
        ok: true,
        order: { orderId: NEXT_ORDER },
      });
    });

    it("stops after six rounds, asking for one more tap", async () => {
      const d = deps({ openPaymentWindow: vi.fn(async () => null) });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "checkout_busy",
      });
      expect(d.orders.placeOrder).toHaveBeenCalledTimes(6);
    });

    // Several stale orders for one phone used up the rounds and answered
    // "payment couldn't start", which wasn't true (a second review).
    it("settles several stale orders for the phone in one tap", async () => {
      const stale = (id: string) =>
        outcome({ ...reconcile(true, false), orderId: id });
      const d = deps({
        placeOrder: answers(
          stale("00000000-0000-4000-8000-000000000001"),
          stale("00000000-0000-4000-8000-000000000002"),
          stale("00000000-0000-4000-8000-000000000003"),
          stale("00000000-0000-4000-8000-000000000004"),
          outcome({}),
        ),
      });
      expect(await runCheckout(request, null, d)).toMatchObject({ ok: true });
      expect(d.orders.closeCheckout).toHaveBeenCalledTimes(4);
    });

    it("keeps the order when the payment can't start", async () => {
      const d = deps();
      d.payments.createRazorpayOrder.mockResolvedValue({
        ok: false,
        reason: "unavailable",
      } as never);
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_unavailable",
      });
      expect(d.orders.openPaymentWindow).not.toHaveBeenCalled();
    });

    it("says unavailable when the window can't be recorded", async () => {
      const d = deps({
        openPaymentWindow: () => Promise.reject(new Error("down")),
      });
      expect(await runCheckout(request, null, d)).toEqual({
        ok: false,
        reason: "payment_unavailable",
      });
    });
  });
});

// The type of deps() is what runCheckout takes.
deps() satisfies CheckoutDeps;

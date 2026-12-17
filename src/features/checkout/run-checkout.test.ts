import { describe, expect, it, vi } from "vitest";
import type { OrderPaymentsResult } from "@/features/payments/server/razorpay-payments";
import type { PaymentStore } from "@/features/payments/start-payment";
import type { OrderDatabase } from "./place-order";
import { type CheckoutDeps, runCheckout } from "./run-checkout";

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
  lines: [{ slug: "ladi-pav", quantity: 2 }],
};
const order = { orderId: "o-1", viewToken: "a".repeat(32), totalPaise: 8000 };

function deps(overrides: Partial<CheckoutDeps> = {}) {
  const orders: OrderDatabase = {
    allowCheckout: vi.fn(async () => true),
    createOrder: vi.fn(async () => ({ order, refusal: null })),
    findOrder: vi.fn(async () => ({
      viewToken: earlier.viewToken,
      lines: earlier.lines,
    })),
  };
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
    });
  });
  const createRazorpayOrder = vi.fn(async () => ({
    ok: true as const,
    order: { id: "order_Fake1", amountPaise: 8000 },
  }));
  const fetchOrderPayments = vi.fn(async (): Promise<OrderPaymentsResult> => ({
    ok: true,
    state: "none",
  }));
  return {
    orders,
    payments: {
      store,
      createRazorpayOrder,
      fetchOrderPayments,
      keyId: "rzp_test_FakeKey0123",
    },
    ...overrides,
  };
}

/** The order the checkout key saved earlier, which this request isn't. */
const earlier = {
  orderId: "8b1f7c56-3c1e-4d8a-9a51-2f4b0c9d1e23",
  viewToken: "b".repeat(32),
  lines: [{ slug: "ladi-pav", quantity: 2 }],
};

/** deps() where create_order answers 'checkout_key_reused', naming it. */
function reusedKey(row: Awaited<ReturnType<PaymentStore["find"]>>) {
  const d = deps();
  vi.mocked(d.orders.createOrder).mockResolvedValue({
    order: null,
    refusal: { message: "checkout_key_reused", details: earlier.orderId },
  });
  vi.mocked(d.payments!.store.find).mockResolvedValue(row);
  return d;
}
const unpaidRow = {
  razorpayOrderId: "order_Earlier1",
  amountPaise: 10000,
  status: "created" as const,
};

describe("runCheckout", () => {
  it("saves the order and answers with what Razorpay Checkout needs", async () => {
    expect(await runCheckout(request, null, deps())).toEqual({
      ok: true,
      order,
      payment: {
        kind: "pay",
        keyId: "rzp_test_FakeKey0123",
        razorpayOrderId: "order_Fake1",
        amountPaise: 8000,
      },
    });
  });

  it("refuses before saving anything when the server has no Razorpay keys", async () => {
    const d = deps({ payments: null });

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "payment_unavailable",
    });
    expect(d.orders.allowCheckout).not.toHaveBeenCalled();
    expect(d.orders.createOrder).not.toHaveBeenCalled();
  });

  it("passes the order's refusals through, starting no payment", async () => {
    const d = deps();
    vi.mocked(d.orders.allowCheckout).mockResolvedValue(false);

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "rate_limited",
    });
    expect(d.payments?.createRazorpayOrder).not.toHaveBeenCalled();
  });

  it("keeps the order but says so when the payment can't start", async () => {
    const d = deps();
    vi.mocked(d.payments!.createRazorpayOrder).mockResolvedValue({
      ok: false,
      reason: "unavailable",
    });

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "payment_unavailable",
    });
    expect(d.orders.createOrder).toHaveBeenCalledOnce();
  });

  it("answers paid for an order that already is", async () => {
    const d = deps();
    vi.mocked(d.payments!.store.find).mockResolvedValue({
      razorpayOrderId: "order_Fake1",
      amountPaise: 8000,
      status: "paid",
    });

    expect(await runCheckout(request, null, d)).toEqual({
      ok: true,
      order,
      payment: { kind: "paid" },
    });
  });
});

// The page answers 'checkout_key_reused' by starting a new key,
// a new order and a new payment. The server says so only once it knows the
// key's saved order wasn't paid.
describe("runCheckout, when the key's saved order isn't this request", () => {
  it("lets the page start a new key when that order's payment never started", async () => {
    const d = reusedKey(null);

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "checkout_key_reused",
    });
    // No payments row: Razorpay's window never opened, nothing to ask.
    expect(d.payments!.store.find).toHaveBeenCalledWith(earlier.orderId);
    expect(d.payments!.fetchOrderPayments).not.toHaveBeenCalled();
  });

  it("lets the page start a new key when Razorpay has no payment for it", async () => {
    const d = reusedKey(unpaidRow);

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "checkout_key_reused",
    });
    expect(d.payments!.fetchOrderPayments).toHaveBeenCalledWith(
      "order_Earlier1",
    );
  });

  it("shows the earlier order, not a second payment, when our database says it's paid", async () => {
    const d = reusedKey({ ...unpaidRow, status: "paid" });

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "already_paid",
      viewToken: earlier.viewToken,
      // What that order holds, so the page takes only this out of the cart.
      lines: earlier.lines,
    });
    expect(d.orders.findOrder).toHaveBeenCalledWith(earlier.orderId);
    expect(d.payments!.fetchOrderPayments).not.toHaveBeenCalled();
  });

  it("shows the earlier order when Razorpay took the money and the webhook hasn't come yet", async () => {
    const d = reusedKey(unpaidRow);
    vi.mocked(d.payments!.fetchOrderPayments).mockResolvedValue({
      ok: true,
      state: "paid",
    });

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "already_paid",
      viewToken: earlier.viewToken,
      lines: earlier.lines,
    });
  });

  it("asks the shopper to wait while a payment for it is still going through", async () => {
    const d = reusedKey(unpaidRow);
    vi.mocked(d.payments!.fetchOrderPayments).mockResolvedValue({
      ok: true,
      state: "in_progress",
    });

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "payment_in_progress",
    });
  });

  it.each([
    [
      "Razorpay can't be asked",
      (d: ReturnType<typeof deps>) =>
        vi
          .mocked(d.payments!.fetchOrderPayments)
          .mockResolvedValue({ ok: false }),
    ],
    [
      "the payments table can't be read",
      (d: ReturnType<typeof deps>) =>
        vi.mocked(d.payments!.store.find).mockRejectedValue(new Error("db")),
    ],
    [
      "the paid order's page can't be found",
      (d: ReturnType<typeof deps>) => {
        vi.mocked(d.payments!.fetchOrderPayments).mockResolvedValue({
          ok: true,
          state: "paid",
        });
        vi.mocked(d.orders.findOrder).mockRejectedValue(new Error("db"));
      },
    ],
  ])("starts nothing new when %s (fails closed)", async (_, breakIt) => {
    const d = reusedKey(unpaidRow);
    breakIt(d);

    expect(await runCheckout(request, null, d)).toEqual({
      ok: false,
      reason: "payment_unavailable",
    });
  });

  it("never starts a payment itself on this path", async () => {
    const d = reusedKey(unpaidRow);
    await runCheckout(request, null, d);
    expect(d.payments!.createRazorpayOrder).not.toHaveBeenCalled();
  });
});

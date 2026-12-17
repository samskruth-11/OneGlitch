// One tap on "Pay ₹X", on the server: the order, then its payment
// (DECISIONS 2026-12-10, "Payments": one button). The server action only
// connects this to the real database, Razorpay and the visitor's IP.
//
// In order:
//   1. No Razorpay keys on this server: refuse before saving anything, so a
//      misconfigured deployment can't fill the shop with unpayable orders.
//   2. placeOrder: check, rate-limit and save (or give back the order saved
//      for this checkout key). Its refusals pass through unchanged, except:
//   3. 'checkout_key_reused' (the key's saved order isn't this request, or
//      can't be paid as it is any more). The page answers that by starting a
//      new key, which means a new order and a new payment. Before it may,
//      earlierPayment asks whether the saved order was paid:
//        none         → 'checkout_key_reused': go ahead with a new key.
//        paid         → 'already_paid', with that order's page token and
//                       its lines: the shopper is shown their order, not
//                       a second payment, and only those items leave
//                       their cart.
//        in_progress  → 'payment_in_progress': wait a minute, try again.
//        unknown      → 'payment_unavailable': we couldn't find out, so we
//                       don't risk it (fail closed).
//   4. startPayment: the order's Razorpay order, reused or created.
//   5. Answer with the order and what the page needs to open Razorpay
//      Checkout (the public key id, the Razorpay order, the amount), or
//      "paid" when it already is. If the payment can't start, the order
//      stays saved and a retry with the same key continues it.
import {
  type EarlierPaymentDeps,
  earlierPayment,
} from "@/features/payments/earlier-payment";
import type { StartPaymentDeps } from "@/features/payments/start-payment";
import { startPayment } from "@/features/payments/start-payment";
import {
  type OrderDatabase,
  type PlacedOrder,
  type PlaceOrderResult,
  placeOrder,
  type SavedOrder,
} from "./place-order";

export type CheckoutPayment =
  | { kind: "pay"; keyId: string; razorpayOrderId: string; amountPaise: number }
  | { kind: "paid" };

type Refused = Extract<PlaceOrderResult, { ok: false }>;

export type CheckoutResult =
  | { ok: true; order: PlacedOrder; payment: CheckoutPayment }
  | Exclude<Refused, { reason: "checkout_key_reused" }>
  // Safe to start a new checkout key: the saved order wasn't paid.
  | { ok: false; reason: "checkout_key_reused" }
  // The key's saved order has been paid: here is its page, and what it
  // holds, so the page takes just that out of the cart (what the shopper
  // added since stays).
  | ({ ok: false; reason: "already_paid" } & SavedOrder)
  // A payment for the key's saved order has started and not finished.
  | { ok: false; reason: "payment_in_progress" }
  // Payments can't start right now (no keys, Razorpay down), or we couldn't
  // find out whether an earlier one went through. If the order was saved,
  // it stays; nobody is charged twice on a retry.
  | { ok: false; reason: "payment_unavailable" };

export type CheckoutDeps = {
  orders: OrderDatabase;
  /** null when this server has no Razorpay keys. */
  payments: (StartPaymentDeps & EarlierPaymentDeps & { keyId: string }) | null;
};

export async function runCheckout(
  request: unknown,
  clientIp: string | null,
  { orders, payments }: CheckoutDeps,
): Promise<CheckoutResult> {
  if (!payments) return { ok: false, reason: "payment_unavailable" };

  const placed = await placeOrder(request, clientIp, orders);
  if (!placed.ok) {
    if (placed.reason !== "checkout_key_reused") return placed;
    return beforeANewKey(placed.previousOrderId, orders, payments);
  }
  const order: PlacedOrder = {
    orderId: placed.orderId,
    viewToken: placed.viewToken,
    totalPaise: placed.totalPaise,
  };

  const payment = await startPayment(order, payments);
  switch (payment.kind) {
    case "unavailable":
      return { ok: false, reason: "payment_unavailable" };
    case "paid":
      return { ok: true, order, payment };
    case "pay":
      return {
        ok: true,
        order,
        payment: { ...payment, keyId: payments.keyId },
      };
  }
}

/** Step 3: what to answer when the key's saved order can't be reused. */
async function beforeANewKey(
  previousOrderId: string | null,
  orders: OrderDatabase,
  payments: EarlierPaymentDeps,
): Promise<CheckoutResult> {
  // No order named: a database older than create_order_replay_rules.
  if (!previousOrderId) return { ok: false, reason: "checkout_key_reused" };

  switch (await earlierPayment(previousOrderId, payments)) {
    case "none":
      return { ok: false, reason: "checkout_key_reused" };
    case "in_progress":
      return { ok: false, reason: "payment_in_progress" };
    case "unknown":
      return { ok: false, reason: "payment_unavailable" };
    case "paid": {
      const saved = await orders.findOrder(previousOrderId).catch(() => null);
      return saved
        ? { ok: false, reason: "already_paid", ...saved }
        : { ok: false, reason: "payment_unavailable" };
    }
  }
}

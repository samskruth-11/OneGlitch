// One tap on "Pay ₹X", on the server: the cart's checkout (its one open
// order), then its payment. The server action only connects this to the
// real database, Razorpay and the visitor's IP.
//
// The cart's checkout is held by the database (migrations checkout_per_cart
// and place_order): one open order per cart key, given back for the same
// request (a second tab, a double tap, a lost answer, a refresh) and
// replaced only once nothing on it can still be paid. The browser keeps
// the cart and its key; it never decides when to start a new order.
//
// In order:
//   1. No Razorpay keys on this server: refuse before saving anything, so a
//      misconfigured deployment can't fill the shop with unpayable orders.
//   2. placeOrder: check, rate-limit, and ask place_order for the cart's
//      checkout. Refusals pass through, except:
//        reconcile     an earlier order (this cart's, or this phone's from
//                      another cart) has a Razorpay order the webhook
//                      hasn't marked paid, however old (a webhook can
//                      arrive up to a day late). Ask Razorpay
//                      (fetchOrderPayments, by that order's capture
//                      window); see reconcile below: a paid order of this
//                      cart is never closed (its answer can come again),
//                      another cart's order is never described.
//                        no answer    → 'payment_unavailable' (fail closed)
//        phone_busy    another cart's order for this phone has a payment
//                      window open: wait, with no details.
//        paid_earlier  the cart's earlier order is paid (it stays open):
//                      its page and items to the same phone, a plain
//                      "already paid" to anyone else; the page then starts
//                      a new key.
//   3. The order's total isn't the one on the Pay button (the page's prices
//      were behind) and the shopper hasn't accepted THIS order's total:
//      'total_changed' with the total and the quote (the order id). Nothing
//      is charged; the next tap that names this quote goes ahead. A changed
//      cart is another order, so another quote.
//   4. startPayment: the order's Razorpay order, reused or created. For an
//      order given back (not new), Razorpay is asked first: captured →
//      "paid" (the webhook hasn't landed yet); authorised but not captured
//      → 'payment_in_progress' (authorised is not paid; a second payment
//      waits until the capture or the refund).
//   5. open_payment_window: record that a window is handed out (for
//      PAYMENT_WINDOW_SECONDS, Razorpay Checkout's `timeout`), so no other
//      tab replaces the order while it may be paid. Refused (the order was
//      replaced or paid a moment ago) → back to step 2.
//   6. Answer with the order and what the page needs to open the window,
//      or "paid" when it already is.
import type { CartLine } from "@/features/cart/cart";
import type { OrderPaymentsResult } from "@/features/payments/server/razorpay-payments";
import type { StartPaymentDeps } from "@/features/payments/start-payment";
import { startPayment } from "@/features/payments/start-payment";
import type { CheckoutRequest } from "./checkout-schema";
import {
  admit,
  type OrderDatabase,
  type PlacedOrder,
  type PlaceOrderResult,
  placeChecked,
} from "./place-order";

/** How long a payment window may stay open: Razorpay Checkout's timeout. */
export const PAYMENT_WINDOW_SECONDS = 600;

/**
 * place_order again after closing or skipping an earlier order: at most
 * this often per tap (each round settles one earlier order; a phone with
 * several old orders may need more than one tap: 'checkout_busy').
 */
const MAX_TRIES = 6;

export type CheckoutPayment =
  | {
      kind: "pay";
      keyId: string;
      razorpayOrderId: string;
      amountPaise: number;
      /** This hand-out of the window; the page releases it when closed. */
      windowId: string;
      /** Razorpay Checkout's `timeout`, in seconds. */
      windowSeconds: number;
    }
  | { kind: "paid" };

type Passed = Exclude<
  PlaceOrderResult,
  { ok: true } | { reason: "reconcile" } | { reason: "paid_earlier" }
>;

export type CheckoutResult =
  | { ok: true; order: PlacedOrder; payment: CheckoutPayment }
  | Passed
  // The cart's earlier order was paid, and this request has its phone:
  // here is its page and what it holds, so the page takes just that out
  // of the cart (what the shopper added since stays).
  | { ok: false; reason: "already_paid"; viewToken: string; lines: CartLine[] }
  // The cart's earlier order was paid, by another phone number: nothing
  // about it is given; the page starts a new key, so the next tap places
  // a new order.
  | { ok: false; reason: "paid_earlier" }
  // The order's total isn't the one the shopper saw; nothing charged.
  | { ok: false; reason: "total_changed"; totalPaise: number; quote: string }
  // Payments can't start right now (no keys, Razorpay down), or we couldn't
  // find out whether an earlier one went through. Nobody is charged twice
  // on a retry.
  | { ok: false; reason: "payment_unavailable" }
  // This tap settled several earlier orders for the phone and more are
  // left; the next tap carries on. Nothing charged.
  | { ok: false; reason: "checkout_busy" };

export type CheckoutDeps = {
  orders: OrderDatabase;
  /** null when this server has no Razorpay keys. */
  payments:
    | (StartPaymentDeps & {
        keyId: string;
        fetchOrderPayments(
          razorpayOrderId: string,
          captureMinutes: number | null,
        ): Promise<OrderPaymentsResult>;
      })
    | null;
};

export async function runCheckout(
  input: unknown,
  clientIp: string | null,
  { orders, payments }: CheckoutDeps,
): Promise<CheckoutResult> {
  if (!payments) return { ok: false, reason: "payment_unavailable" };
  const admitted = await admit(input, clientIp, orders);
  if (!admitted.ok) return admitted;
  const { request } = admitted;

  // Other carts' orders Razorpay reported captured: gone past, not closed.
  const skip: string[] = [];
  for (let tries = 1; tries <= MAX_TRIES; tries++) {
    const placed = await placeChecked(request, orders, skip);
    if (placed.ok) {
      const done = await pay(placed, request, orders, payments);
      if (done) return done;
    } else if (placed.reason === "reconcile") {
      const answer = await reconcile(placed, orders, payments);
      if (answer === "skip") skip.push(placed.orderId);
      else if (answer) return answer;
    } else if (placed.reason === "paid_earlier") {
      return paidEarlier(placed.orderId, placed.viewToken, orders);
    } else {
      return placed;
    }
    // An earlier order was closed or skipped, or the order changed under
    // us: again.
  }
  // Each round closed or skipped one earlier order; more are left (several
  // old orders for this phone). The next tap carries on from there.
  return { ok: false, reason: "checkout_busy" };
}

/** Steps 3-6; null when the order was closed meanwhile (try again). */
async function pay(
  { order, paid, resumed }: Extract<PlaceOrderResult, { ok: true }>,
  request: Pick<CheckoutRequest, "shownTotalPaise" | "acceptedQuote">,
  orders: OrderDatabase,
  payments: NonNullable<CheckoutDeps["payments"]>,
): Promise<CheckoutResult | null> {
  if (paid) return { ok: true, order, payment: { kind: "paid" } };
  if (
    order.totalPaise !== request.shownTotalPaise &&
    request.acceptedQuote !== order.orderId
  ) {
    return {
      ok: false,
      reason: "total_changed",
      totalPaise: order.totalPaise,
      quote: order.orderId,
    };
  }

  const payment = await startPayment(order, payments);
  if (payment.kind === "unavailable") {
    return { ok: false, reason: "payment_unavailable" };
  }
  if (payment.kind === "paid") {
    return { ok: true, order, payment: { kind: "paid" } };
  }
  // The same order again (a retry, a second tab, a reload after the window
  // said "paid"): our database hears of a capture only from the webhook,
  // so ask Razorpay. Captured → it's paid; authorised → the capture is on
  // its way, and a second payment waits (Razorpay refuses one anyway).
  // A try that's only "created" (a UPI request not approved yet) doesn't
  // block a second window on the same Razorpay order: Razorpay binds one
  // successful payment to an order, refuses payments once it's paid, and
  // refunds a late authorisation that started before the capture
  // (docs/payments/orders, read 24 Dec 2026). So two tabs on one Razorpay
  // order can't both keep money, and blocking would stop an honest retry
  // after a UPI request the shopper abandoned.
  if (resumed) {
    const asked = await payments
      .fetchOrderPayments(payment.razorpayOrderId, payment.captureMinutes)
      .catch((): OrderPaymentsResult => ({ ok: false }));
    if (!asked.ok) return { ok: false, reason: "payment_unavailable" };
    if (asked.state === "paid") {
      return { ok: true, order, payment: { kind: "paid" } };
    }
    if (asked.authorized) return { ok: false, reason: "payment_in_progress" };
  }
  let windowId: string | null;
  try {
    windowId = await orders.openPaymentWindow(
      order.orderId,
      PAYMENT_WINDOW_SECONDS,
    );
  } catch {
    return { ok: false, reason: "payment_unavailable" };
  }
  if (!windowId) return null;
  return {
    ok: true,
    order,
    payment: {
      kind: "pay",
      keyId: payments.keyId,
      razorpayOrderId: payment.razorpayOrderId,
      amountPaise: payment.amountPaise,
      windowId,
      windowSeconds: PAYMENT_WINDOW_SECONDS,
    },
  };
}

/**
 * Step 2's reconcile: an answer, null once the earlier order is closed, or
 * "skip" to go past it (in both cases: place_order again).
 *
 * This cart's own order:
 *   captured     paid: NOT closed, so a lost answer (or a lookup that
 *                fails) is heard again on the next tap instead of a new
 *                order for the whole cart; the page starts a new key.
 *   in progress  wait.
 *   none         closed, then place_order again.
 * Another cart's order for the same phone (another device, a tab with a
 * second key, or most often this shopper's own last order: after paying,
 * the page starts a new key): nothing about it is ever answered.
 *   captured     it can take no more money, and it's its own cart's
 *                checkout: gone past ("skip"), not closed, not waited for
 *                (the webhook may land late, or never).
 *   in progress  'phone_busy': wait a few minutes.
 *   none         closed (an authorisation past its capture window is
 *                refunded, so it counts here too), then place_order again.
 */
async function reconcile(
  earlier: Extract<PlaceOrderResult, { reason: "reconcile" }>,
  orders: OrderDatabase,
  payments: NonNullable<CheckoutDeps["payments"]>,
): Promise<CheckoutResult | "skip" | null> {
  try {
    // A window was handed out, so there is a Razorpay order; without one
    // (never expected) nothing can have been paid on it.
    const asked = earlier.razorpayOrderId
      ? await payments.fetchOrderPayments(
          earlier.razorpayOrderId,
          earlier.captureMinutes,
        )
      : ({ ok: true, state: "none", authorized: false } as const);
    if (!asked.ok) return { ok: false, reason: "payment_unavailable" };
    if (asked.state !== "none") {
      if (!earlier.ownCart) {
        return asked.state === "paid"
          ? "skip"
          : { ok: false, reason: "phone_busy" };
      }
      if (asked.state === "in_progress") {
        return { ok: false, reason: "payment_in_progress" };
      }
      return paidEarlier(
        earlier.orderId,
        earlier.samePhone ? "ask" : null,
        orders,
      );
    }
    // Refused: a window was opened on it meanwhile. Wait for that one.
    if (await orders.closeCheckout(earlier.orderId)) return null;
    return {
      ok: false,
      reason: earlier.ownCart ? "payment_in_progress" : "phone_busy",
    };
  } catch {
    return { ok: false, reason: "payment_unavailable" };
  }
}

/**
 * An earlier order of this cart was paid. Its page and items go only to a
 * request with that order's phone number (`viewToken` given by the
 * database, or "ask" after the reconcile); to anyone else, only that it
 * was paid.
 */
async function paidEarlier(
  orderId: string,
  viewToken: string | null | "ask",
  orders: OrderDatabase,
): Promise<CheckoutResult> {
  if (viewToken === null) return { ok: false, reason: "paid_earlier" };
  const saved = await orders.findOrder(orderId).catch(() => null);
  return saved
    ? { ok: false, reason: "already_paid", ...saved }
    : { ok: false, reason: "payment_unavailable" };
}

"use client";

// One tap on "Pay ₹X" in the browser: CheckoutForm's onSubmit.
//
// The server holds the cart's checkout (run-checkout.ts): one open order
// per cart key, given back on every try and in every tab, replaced only
// when nothing on it can still be paid. The page only sends the cart and
// shows what comes back.
//
// In order:
//   1. The form hands over the checked customer.
//   2. The request is built from the cart as the page shows it: only the
//      lines that can be ordered today (orderableLines), by product id,
//      never a price; the total on the Pay button (only compared, never
//      charged); the quote the shopper accepted, if this cart got one; and
//      this shop's checkout key (checkout-key.ts), the same on every try.
//   3. placeOrderAction. If the call itself fails (offline, server
//      unreachable), the shopper is told and the cart is left as it is.
//   4. The answer:
//        total_changed  a price changed since the page loaded: say the new
//                       total, remember the quote for THIS cart, refresh
//                       the page. The next tap with the same cart sends
//                       the quote and goes ahead; a changed cart drops it.
//        already_paid   the cart's earlier order was paid (the page never
//                       heard): that order's items leave the cart (what was
//                       added since stays), the next checkout gets a new
//                       key, `alreadyPaid` holds the order's page. The
//                       server keeps that order as the old key's checkout,
//                       so if this answer is lost the next tap hears it
//                       again rather than paying twice.
//        paid_earlier   the same, paid with another phone number: only a
//                       message; a new key, the cart unchanged.
//        phone_busy     another cart's order for this number may be
//                       mid-payment: a message, nothing changed.
//        a refusal      orderProblem says what to show; for a stale
//                       catalogue the page's data is refreshed first.
//        ok             Razorpay's window opens for the order (or, already
//                       paid, it goes straight to step 6).
//   5. Closed without paying, or the window can't load → a message; the
//      server is told the window is closed (releasePaymentWindowAction), so
//      a changed cart needn't wait for the window's time to run out; the
//      order stays the cart's checkout, and the same cart's next tap
//      reuses it.
//   6. The window says paid: it hands back Razorpay's ids and signature,
//      and our server checks them and asks Razorpay whether the payment
//      was CAPTURED (confirmPaymentAction). The order page's token is kept
//      for this tab (last-order.ts). `paid` holds the order and a copy of
//      what was ordered, for the screen:
//        captured       status "paid": the shop's cart is emptied and the
//                       next checkout gets a new key ("Payment successful").
//        anything else  status "pending" (authorised is not paid, or the
//                       check itself failed): the cart and the key stay
//                       ("Payment on its way"), and a second payment for
//                       this cart is refused by the server meanwhile.
//   6b. While pending, the order's status is read (usePaymentSettled)
//      until the webhook records the capture → "paid" as above, or a
//      failure → "failed" (the cart is still there; "Try again").
//   7. `paid` is dropped when the page is hidden (see the effect below).
// Only the webhook marks the order paid in the database.
import { useLayoutEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "@/features/i18n/navigation";
import type { CartLine } from "@/features/cart/cart";
import { useCartStore } from "@/features/cart/cart-store";
import { type CartView, orderableLines } from "@/features/cart/cart-view";
import { payWithRazorpay } from "@/features/payments/razorpay-checkout";
import { confirmPaymentAction } from "@/features/payments/server/confirm-payment-action";
import { formatPaise } from "@/lib/money";
import { checkoutKey, newCheckoutKey } from "./checkout-key";
import { type Customer, MAX_ORDER_LINES } from "./checkout-schema";
import type { CheckoutFormOutcome } from "./components/checkout-form";
import { saveLastOrder } from "./last-order";
import { orderProblem } from "./order-problem";
import type { PlacedOrder } from "./place-order";
import type { CheckoutPayment, CheckoutResult } from "./run-checkout";
import { usePaymentSettled } from "./use-payment-settled";
import {
  placeOrderAction,
  releasePaymentWindowAction,
} from "./server/place-order-action";

/** An order Razorpay's window said was paid, as the page keeps it. */
export type PaidOrder = {
  order: PlacedOrder;
  /**
   * paid: captured (our server asked Razorpay, or the database knows); the
   * cart is emptied. pending: authorised or not confirmed yet; the cart
   * stays until it's paid. failed: Razorpay reported it failed; the cart
   * is still there to try again.
   */
  status: "paid" | "pending" | "failed";
  /** What was ordered: the lines that could be ordered, as the page showed them. */
  lines: { productId: string; name: string; quantity: number }[];
  customer: Customer;
};

type Options = { shop: string; shopName: string; view: CartView };
type Outcome = Promise<CheckoutFormOutcome | void>;

export function usePlaceOrder({ shop, shopName, view }: Options) {
  const t = useTranslations("Checkout");
  const format = useFormatter();
  const router = useRouter();
  const [paid, setPaid] = useState<PaidOrder | null>(null);
  // An earlier payment that went through without this page hearing.
  const [alreadyPaid, setAlreadyPaid] = useState<{ viewToken: string } | null>(
    null,
  );

  // Step 7: forget the paid order when this page is hidden. Next.js keeps a
  // page you leave (React's <Activity>) and shows it again with its state:
  // the next visit to checkout, with a new cart, showed the last order's
  // "Payment successful" and couldn't be paid. A layout effect's cleanup
  // runs at the moment the page is hidden. `shown` covers the answer that
  // arrives AFTER the page was hidden: setting `paid` then would bring the
  // same stale screen back on the next visit.
  const shown = useRef(false);
  // The quote the server named for a changed total, and the cart it was
  // for: sent back only while the cart is still that cart.
  const quote = useRef<{ id: string; cart: string } | null>(null);
  useLayoutEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      quote.current = null;
      setPaid(null);
      setAlreadyPaid(null);
    };
  }, []);

  async function onSubmit(customer: Customer): Outcome {
    const lines = orderableLines(view);
    // The server takes at most MAX_ORDER_LINES different items (the same
    // constant, in its schema). Said here, with the numbers: the server's
    // refusal for a request that breaks its shape is one general message
    // ("the shop's list changed"), which was wrong for this.
    if (lines.length > MAX_ORDER_LINES) {
      return {
        message: t("tooManyItems", {
          max: MAX_ORDER_LINES,
          count: lines.length,
          extra: lines.length - MAX_ORDER_LINES,
        }),
      };
    }
    const cart = cartSignature(lines, view.subtotalPaise);
    let result: CheckoutResult;
    try {
      result = await placeOrderAction({
        checkoutKey: checkoutKey(shop),
        shop,
        customer,
        lines,
        shownTotalPaise: view.subtotalPaise,
        acceptedQuote: quote.current?.cart === cart ? quote.current.id : null,
      });
    } catch {
      return { message: t("offline") };
    }
    if (result.ok) return pay(result.order, result.payment, customer);

    if (result.reason === "total_changed") {
      quote.current = { id: result.quote, cart };
      router.refresh();
      return {
        message: t("totalChanged", { total: formatPaise(result.totalPaise) }),
      };
    }

    // The cart's earlier order was paid without this page hearing. Nothing
    // more is charged; the shopper is shown that order instead. Only that
    // order's items leave the cart: what the shopper added since (why they
    // tapped Pay again) isn't in it, and stays to be ordered.
    if (result.reason === "already_paid") {
      useCartStore.getState().removePurchased(shop, result.lines);
      newCheckoutKey(shop);
      saveLastOrder(shop, result.viewToken);
      if (shown.current) setAlreadyPaid({ viewToken: result.viewToken });
      return;
    }

    // The cart's earlier order was paid by someone else's details: nothing
    // about it is shown. That order stays its key's checkout on the server
    // (so a lost answer comes again), so the page moves on to a new key and
    // the next tap places a new order. The cart stays.
    if (result.reason === "paid_earlier") newCheckoutKey(shop);

    const problem = orderProblem(result, (id) => nameIn(view, id));
    if (problem.kind === "fields") return { fieldErrors: problem.fieldErrors };
    if (problem.refresh) router.refresh();
    return {
      message: t(problem.key, {
        count: problem.names.length,
        items: format.list(problem.names),
      }),
    };
  }

  async function pay(
    order: PlacedOrder,
    payment: CheckoutPayment,
    customer: Customer,
  ): Outcome {
    // Already paid (the database, or Razorpay's capture): no check.
    let confirmed = true;
    if (payment.kind === "pay") {
      const ending = await payWithRazorpay({
        keyId: payment.keyId,
        razorpayOrderId: payment.razorpayOrderId,
        amountPaise: payment.amountPaise,
        shopName,
        description: t("paymentDescription", { shop: shopName }),
        customer: { name: customer.name, phone: customer.phone },
        timeoutSeconds: payment.windowSeconds,
      });
      if (ending.kind !== "paid") {
        // No window is open now: the server may replace the order at once
        // instead of when the window's time runs out. Best effort: the
        // window's own time limit ends the hold anyway.
        releasePaymentWindowAction(payment.windowId).catch(() => {});
        return {
          message: t(
            ending.kind === "dismissed"
              ? "paymentDismissed"
              : "paymentWindowUnavailable",
          ),
        };
      }
      confirmed = await confirmedByServer({
        orderId: order.orderId,
        razorpayOrderId: ending.razorpayOrderId,
        razorpayPaymentId: ending.razorpayPaymentId,
        signature: ending.signature,
      });
    }
    // The order's page is kept for this tab either way: a reload leads back.
    saveLastOrder(shop, order.viewToken);
    quote.current = null;
    if (confirmed) finishPaid();
    if (shown.current) {
      setPaid({
        order,
        status: confirmed ? "paid" : "pending",
        lines: orderedLines(view),
        customer,
      });
    }
  }

  /** Captured: this checkout is over. The cart goes, the key is replaced. */
  function finishPaid() {
    useCartStore.getState().clear(shop);
    newCheckoutKey(shop);
  }

  // Step 6b: authorised is not paid. While the screen says "on its way",
  // the order's status is read until the capture (or a failure) lands.
  usePaymentSettled(paid?.status === "pending" ? paid.order : null, (how) => {
    if (how === "paid") finishPaid();
    setPaid((current) => current && { ...current, status: how });
  });

  /** "Try again" after a failed payment: back to the form, cart intact. */
  const retry = () => setPaid(null);

  return { onSubmit, paid, alreadyPaid, retry };
}

/** Our server's answer to Razorpay's proof; no answer counts as "not yet". */
async function confirmedByServer(proof: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
}): Promise<boolean> {
  try {
    return (await confirmPaymentAction(proof)).confirmed;
  } catch {
    return false;
  }
}

/** The cart as it was sent: a quote holds only for this same cart. */
function cartSignature(lines: readonly CartLine[], totalPaise: number) {
  return `${totalPaise}|${lines.map((l) => `${l.productId}x${l.quantity}`).join(",")}`;
}

/** The lines that went into the order (available ones), with their names. */
function orderedLines(view: CartView): PaidOrder["lines"] {
  return view.lines.flatMap((line) =>
    line.status === "available"
      ? [
          {
            productId: line.productId,
            name: line.product.name,
            quantity: line.quantity,
          },
        ]
      : [],
  );
}

function nameIn(view: CartView, productId: string): string | undefined {
  const line = view.lines.find((l) => l.productId === productId);
  return line && line.status !== "unavailable" ? line.product.name : undefined;
}

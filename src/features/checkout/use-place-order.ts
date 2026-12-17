"use client";

// One tap on "Pay ₹X" in the browser: CheckoutForm's onSubmit.
//
// In order:
//   1. The form hands over the checked customer.
//   2. The request is built from the cart as the page shows it: only the
//      lines that can be ordered today (orderableLines), never a price;
//      plus this shop's checkout key (checkout-key.ts), the same on every
//      try and after a refresh.
//   3. placeOrderAction saves the order and starts its payment on the
//      server. If the call itself fails (offline, server unreachable), the
//      shopper is told and the cart is left as it is.
//   4. If the key's saved order can't be reused (the cart or details
//      changed since, or it's too old or out of date) and the server has
//      made sure it wasn't paid (run-checkout.ts, step 3), a new key is
//      made and the request sent once more.
//   4b. If that saved order WAS paid (the shopper approved the payment and
//      this page never heard: the window was closed first, or the tab
//      reloaded), nothing new is started. That order's items are taken out
//      of the cart (anything added since stays), the next checkout gets a
//      new key, and `alreadyPaid` holds the order's page for the screen.
//      If its payment is still going through, a message asks the shopper
//      to wait (orderProblem).
//   5. Refused: orderProblem says what to show; for a stale catalogue the
//      page's data is refreshed first, so the summary shows today's stock.
//   6. Saved: if the order's total isn't the one on the Pay button (a price
//      changed and the page hasn't caught up), the shopper is told the new
//      total and the page is refreshed; nothing is charged. Otherwise
//      Razorpay's payment window opens for the order. Closed without
//      paying, or the window can't load → a message; the order stays saved,
//      and the next tap reuses it and its Razorpay order (same key).
//   7. Paid: the window hands back Razorpay's ids and signature, and our
//      server checks them (confirmPaymentAction). Either way Razorpay took
//      the money, so the shop's cart is emptied and the next checkout gets
//      a new key. `paid` holds the order, whether the check confirmed it,
//      and a copy of what was ordered (the cart is gone) for the screen.
//      An order the database already says is paid needs no check. The
//      order page's token is also kept for this tab (last-order.ts), so
//      the checkout can lead back to the order after a reload.
//   8. `paid` is dropped when the page is hidden (see the effect below).
// Only the webhook (Step 29) marks the order paid in the database; the
// check only lets the page say "successful" truthfully.
import { useLayoutEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "@/features/i18n/navigation";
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
import { placeOrderAction } from "./server/place-order-action";

/** A paid order, as the page keeps it after the cart is emptied. */
export type PaidOrder = {
  order: PlacedOrder;
  /** Our server checked Razorpay's signature (or the database said paid). */
  confirmed: boolean;
  /** What was ordered: the lines that could be ordered, as the page showed them. */
  lines: { slug: string; name: string; quantity: number }[];
  customer: Customer;
};

type Options = { shop: string; shopName: string; view: CartView };
type Outcome = Promise<CheckoutFormOutcome | void>;

export function usePlaceOrder({ shop, shopName, view }: Options) {
  const t = useTranslations("Checkout");
  const format = useFormatter();
  const router = useRouter();
  const [paid, setPaid] = useState<PaidOrder | null>(null);
  // An earlier payment that went through without this page hearing (4b).
  const [alreadyPaid, setAlreadyPaid] = useState<{ viewToken: string } | null>(
    null,
  );

  // Step 8: forget the paid order when this page is hidden. Next.js keeps a
  // page you leave (React's <Activity>) and shows it again with its state:
  // the next visit to checkout, with a new cart, showed the last order's
  // "Payment successful" and couldn't be paid. A layout
  // effect's cleanup runs at the moment the page is hidden.
  // `shown` covers the answer that arrives AFTER the page was hidden (the
  // shopper left while our server was checking Razorpay's proof): setting
  // `paid` then would bring the same stale screen back on the next visit.
  const shown = useRef(false);
  // The total the shopper has been told about, when it wasn't the button's.
  const toldTotal = useRef<number | null>(null);
  useLayoutEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      toldTotal.current = null;
      setPaid(null);
      setAlreadyPaid(null);
    };
  }, []);

  async function onSubmit(customer: Customer): Outcome {
    const lines = orderableLines(view);
    // The server takes at most MAX_ORDER_LINES different items (the same
    // constant, in its schema). Said here, with the numbers: the server's
    // refusal for a request that breaks its shape is one general message
    // ("the shop's list changed"), which was wrong for this and told the
    // shopper to try again, which couldn't work.
    if (lines.length > MAX_ORDER_LINES) {
      return {
        message: t("tooManyItems", {
          max: MAX_ORDER_LINES,
          count: lines.length,
          extra: lines.length - MAX_ORDER_LINES,
        }),
      };
    }
    const send = (key: string) =>
      placeOrderAction({ checkoutKey: key, shop, customer, lines });
    let result: CheckoutResult;
    try {
      result = await send(checkoutKey(shop));
      if (!result.ok && result.reason === "checkout_key_reused") {
        result = await send(newCheckoutKey(shop));
      }
    } catch {
      return { message: t("offline") };
    }
    if (result.ok) return pay(result.order, result.payment, customer);

    // Step 4b: the key's saved order was paid without this page hearing.
    // Nothing more is charged; the shopper is shown that order instead.
    // Only that order's items leave the cart: what the shopper added since
    // (why they tapped Pay again) isn't in it, and stays to be ordered.
    if (result.reason === "already_paid") {
      useCartStore.getState().removePurchased(shop, result.lines);
      newCheckoutKey(shop);
      saveLastOrder(shop, result.viewToken);
      if (shown.current) setAlreadyPaid({ viewToken: result.viewToken });
      return;
    }

    const problem = orderProblem(result, (slug) => nameIn(view, slug));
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
    // Already paid in the database (the webhook got there first): no check.
    let confirmed = true;
    if (payment.kind === "pay") {
      // The button said "Pay ₹X" from the page's prices; the order holds
      // the server's. If they differ (a price changed and this page hasn't
      // caught up), nobody is charged an amount they weren't shown: say the
      // new total, bring the page up to date, and let them tap again (the
      // same key gives this same order back).
      // Told once is enough: if the refresh can't bring the new price (the
      // page's cached catalogue missed the change), the next tap for the
      // same amount goes ahead, or the shopper could never pay.
      if (
        payment.amountPaise !== view.subtotalPaise &&
        payment.amountPaise !== toldTotal.current
      ) {
        toldTotal.current = payment.amountPaise;
        router.refresh();
        return {
          message: t("totalChanged", {
            total: formatPaise(payment.amountPaise),
          }),
        };
      }
      const ending = await payWithRazorpay({
        keyId: payment.keyId,
        razorpayOrderId: payment.razorpayOrderId,
        amountPaise: payment.amountPaise,
        shopName,
        description: t("paymentDescription", { shop: shopName }),
        customer: { name: customer.name, phone: customer.phone },
      });
      if (ending.kind === "dismissed") {
        return { message: t("paymentDismissed") };
      }
      if (ending.kind === "unavailable") {
        return { message: t("paymentWindowUnavailable") };
      }
      confirmed = await confirmedByServer({
        orderId: order.orderId,
        razorpayOrderId: ending.razorpayOrderId,
        razorpayPaymentId: ending.razorpayPaymentId,
        signature: ending.signature,
      });
    }
    useCartStore.getState().clear(shop);
    newCheckoutKey(shop);
    saveLastOrder(shop, order.viewToken);
    toldTotal.current = null;
    if (shown.current)
      setPaid({ order, confirmed, lines: orderedLines(view), customer });
  }

  return { onSubmit, paid, alreadyPaid };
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

/** The lines that went into the order (available ones), with their names. */
function orderedLines(view: CartView): PaidOrder["lines"] {
  return view.lines.flatMap((line) =>
    line.status === "available"
      ? [{ slug: line.slug, name: line.product.name, quantity: line.quantity }]
      : [],
  );
}

function nameIn(view: CartView, slug: string): string | undefined {
  const line = view.lines.find((l) => l.slug === slug);
  return line && line.status !== "unavailable" ? line.product.name : undefined;
}

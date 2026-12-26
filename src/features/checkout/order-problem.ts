// When an order isn't placed: what the shopper is told, worked out from
// runCheckout's result. Pure, so every refusal is tested without a page.
//
// - A bad field goes back under that field.
// - Anything else is one message: a key in the `Checkout` messages group,
//   with the products' names where it's about products (found by product
//   id in the page's cart). Some refusals mean the page's catalogue is out
//   of date (a product sold out or was removed since the page loaded), so
//   the page refreshes it: the summary and the cart then show today's
//   stock, and a sold-out line drops out of the order by itself
//   (orderableLines).
// A changed total (`total_changed`) is the page's own case: it names the
// new total and remembers the quote (use-place-order.ts).
import type { CheckoutResult } from "./run-checkout";

type Refusal = Exclude<
  Extract<CheckoutResult, { ok: false }>,
  { reason: "total_changed" }
>;

export type OrderMessageKey =
  | "soldOut"
  | "noLongerSold"
  | "cartChanged"
  | "tooLarge"
  | "rateLimited"
  | "unavailable"
  | "paymentUnavailable"
  | "paymentInProgress"
  | "alreadyPaid"
  | "paidEarlier"
  | "phoneBusy"
  | "checkoutBusy";

export type OrderProblem =
  | {
      kind: "fields";
      fieldErrors: Extract<
        Refusal,
        { reason: "invalid_customer" }
      >["fieldErrors"];
    }
  | {
      kind: "message";
      key: OrderMessageKey;
      /** The products it's about, by name (unknown names left out). */
      names: string[];
      /** Fetch today's catalogue again before the shopper retries. */
      refresh: boolean;
    };

export function orderProblem(
  refusal: Refusal,
  nameOf: (productId: string) => string | undefined,
): OrderProblem {
  switch (refusal.reason) {
    case "invalid_customer":
      return { kind: "fields", fieldErrors: refusal.fieldErrors };
    case "sold_out":
    case "unknown_product":
      return {
        kind: "message",
        key: refusal.reason === "sold_out" ? "soldOut" : "noLongerSold",
        names: refusal.productIds
          .map(nameOf)
          .filter((name): name is string => Boolean(name)),
        refresh: true,
      };
    // The cart no longer fits the shop (a stale page, or a shop renamed).
    case "invalid_cart":
    case "unknown_shop":
      return message("cartChanged", true);
    case "total_too_large":
      return message("tooLarge");
    case "rate_limited":
      return message("rateLimited");
    case "unavailable":
      return message("unavailable");
    case "payment_unavailable":
      return message("paymentUnavailable");
    case "payment_in_progress":
      return message("paymentInProgress");
    // usePlaceOrder shows the paid order instead of a message; if this is
    // ever reached, say the true thing: nothing more will be charged.
    case "already_paid":
      return message("alreadyPaid");
    // Paid by someone with another phone number: nothing about that order
    // is shown, and the next tap starts a new one.
    case "paid_earlier":
      return message("paidEarlier");
    // Another cart's order for this phone may be mid-payment: nothing
    // about it is shown, the cart stays as it is.
    case "phone_busy":
      return message("phoneBusy");
    // Several old orders for the phone were settled and more are left:
    // say so plainly, the next tap goes on from there.
    case "checkout_busy":
      return message("checkoutBusy");
  }
}

function message(key: OrderMessageKey, refresh = false): OrderProblem {
  return { kind: "message", key, names: [], refresh };
}

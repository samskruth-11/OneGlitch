// Placing an order, in order (runCheckout calls this; the server action is
// only a thin wrapper):
//   1. Check the request with checkoutRequestSchema. A bad field goes back
//      to the form as a message under that field (each of the four address
//      fields has its own); a bad cart means the page is out of date. The
//      same check joins the address fields into the one text the database
//      keeps, so from here on the request holds `customer.address`.
//   2. Ask the rate limit (allow_checkout). It's its own database call and
//      commits on its own, so the attempt counts even if step 3 refuses.
//   3. place_order (migration place_order): one transaction that finds the
//      cart's open order and gives it back, or replaces it when nothing on
//      it can still be paid, or says why it can't yet; then prices the
//      cart from today's catalogue and saves the new order.
//   4. Turn its outcome, or its refusal (unknown_product, sold_out...), into
//      a result runCheckout acts on.
// admit is steps 1-2, placeChecked steps 3-4: runCheckout calls
// placeChecked again after it has closed an earlier order.
// The database calls are passed in, so this is tested with fakes.
// Nothing here logs: the request holds a name, a phone and an address.
import { z } from "zod";
import {
  type CheckoutRequest,
  checkoutRequestSchema,
  CUSTOMER_FIELDS,
  type CustomerField,
} from "./checkout-schema";

export type PlacedOrder = {
  orderId: string;
  viewToken: string;
  totalPaise: number;
};

type Refused =
  | {
      ok: false;
      reason: "invalid_customer";
      fieldErrors: Partial<Record<CustomerField, string>>;
    }
  // The cart no longer fits this shop: reload it and try again.
  | { ok: false; reason: "invalid_cart" | "unknown_shop" | "total_too_large" }
  | { ok: false; reason: "unknown_product" | "sold_out"; productIds: string[] }
  | { ok: false; reason: "rate_limited" }
  // Anything unexpected (the database down, a bug): "try again shortly".
  | { ok: false; reason: "unavailable" };

export type PlaceOrderResult =
  // The cart's checkout: new, the same one again, or already paid.
  // `resumed`: given back, not new, so a payment may already be on it.
  | { ok: true; order: PlacedOrder; paid: boolean; resumed: boolean }
  | Refused
  // A payment window may be open on the cart's earlier order: wait.
  | { ok: false; reason: "payment_in_progress" }
  // Another cart's order for this phone may still have a payment in
  // flight: wait, and learn nothing about that order.
  | { ok: false; reason: "phone_busy" }
  // The cart's earlier order was paid. It stays the cart's checkout, so
  // this answer comes again until the browser starts a new key. Its page
  // token only when this request has that order's phone number.
  | {
      ok: false;
      reason: "paid_earlier";
      orderId: string;
      viewToken: string | null;
    }
  // An earlier order may have a payment Razorpay knows of: ask first.
  | {
      ok: false;
      reason: "reconcile";
      orderId: string;
      razorpayOrderId: string | null;
      samePhone: boolean;
      /** This cart's own order, or another cart's for the same phone. */
      ownCart: boolean;
      /** Its Razorpay order's capture window (null: Razorpay's default). */
      captureMinutes: number | null;
    };

/** One row of place_order's answer. */
export type PlaceOutcome = {
  outcome: string;
  orderId: string;
  viewToken: string | null;
  totalPaise: number | null;
  razorpayOrderId: string | null;
  samePhone: boolean;
  ownCart: boolean;
  captureMinutes: number | null;
};

/** How the database says no: the key is the message, ids in details. */
export type DatabaseRefusal = { message: string; details?: string | null };

export type OrderDatabase = {
  allowCheckout(phone: string, ip: string | null): Promise<boolean>;
  /**
   * `skipOrderIds`: other carts' orders the server has found captured (the
   * webhook not landed yet); place_order goes past them.
   */
  placeOrder(
    request: CheckoutRequest,
    skipOrderIds: readonly string[],
  ): Promise<
    | { outcome: PlaceOutcome; refusal: null }
    | { outcome: null; refusal: DatabaseRefusal }
  >;
  /**
   * A saved order's page token and what it holds, to lead a shopper to an
   * order they've paid and take just those items out of their cart.
   */
  findOrder(orderId: string): Promise<SavedOrder | null>;
  /** close_checkout: true once the order is closed. */
  closeCheckout(orderId: string): Promise<boolean>;
  /** open_payment_window: the window's id, or null (order closed or paid). */
  openPaymentWindow(orderId: string, seconds: number): Promise<string | null>;
};

export type SavedOrder = {
  viewToken: string;
  /** By product id, as a cart holds them (lines of deleted products left out). */
  lines: { productId: string; quantity: number }[];
};

/** Steps 1-2: the checked request, or why it can't go on. */
export async function admit(
  input: unknown,
  clientIp: string | null,
  db: Pick<OrderDatabase, "allowCheckout">,
): Promise<{ ok: true; request: CheckoutRequest } | Refused> {
  const parsed = checkoutRequestSchema.safeParse(input);
  if (!parsed.success) return invalidRequest(parsed.error);
  try {
    if (!(await db.allowCheckout(parsed.data.customer.phone, clientIp))) {
      return { ok: false, reason: "rate_limited" };
    }
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, request: parsed.data };
}

/** Steps 3-4, for a request that passed admit. */
export async function placeChecked(
  request: CheckoutRequest,
  db: OrderDatabase,
  skipOrderIds: readonly string[] = [],
): Promise<PlaceOrderResult> {
  try {
    const { outcome, refusal } = await db.placeOrder(request, skipOrderIds);
    return outcome ? fromOutcome(outcome) : fromRefusal(refusal);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** The first message for each customer field; any other problem is the cart. */
function invalidRequest(error: z.ZodError): Refused {
  const fieldErrors: Partial<Record<CustomerField, string>> = {};
  for (const issue of error.issues) {
    const [group, field] = issue.path;
    if (group === "customer" && isCustomerField(field)) {
      fieldErrors[field] ??= issue.message;
    } else {
      return { ok: false, reason: "invalid_cart" };
    }
  }
  return { ok: false, reason: "invalid_customer", fieldErrors };
}

/** One of the form's fields, by the schema's own list (no second copy). */
function isCustomerField(value: unknown): value is CustomerField {
  return CUSTOMER_FIELDS.includes(value as CustomerField);
}

/** place_order's outcomes (migration place_order). */
export function fromOutcome(row: PlaceOutcome): PlaceOrderResult {
  switch (row.outcome) {
    case "placed":
    case "resumed":
    case "paid":
      if (!row.viewToken || row.totalPaise === null) break;
      return {
        ok: true,
        order: {
          orderId: row.orderId,
          viewToken: row.viewToken,
          totalPaise: row.totalPaise,
        },
        paid: row.outcome === "paid",
        resumed: row.outcome === "resumed",
      };
    case "already_paid":
      return {
        ok: false,
        reason: "paid_earlier",
        orderId: row.orderId,
        // The database gives it only for the same phone; checked again.
        viewToken: row.samePhone ? row.viewToken : null,
      };
    case "in_progress":
      return { ok: false, reason: "payment_in_progress" };
    case "phone_busy":
      return { ok: false, reason: "phone_busy" };
    case "reconcile":
      return {
        ok: false,
        reason: "reconcile",
        orderId: row.orderId,
        razorpayOrderId: row.razorpayOrderId,
        samePhone: row.samePhone,
        ownCart: row.ownCart,
        captureMinutes: row.captureMinutes,
      };
  }
  return { ok: false, reason: "unavailable" };
}

/** place_order's refusal keys. */
export function fromRefusal(refusal: DatabaseRefusal): Refused {
  switch (refusal.message) {
    case "unknown_product":
    case "sold_out":
      return {
        ok: false,
        reason: refusal.message,
        productIds: (refusal.details ?? "")
          .split(",")
          .filter((id) => z.uuid().safeParse(id).success),
      };
    case "unknown_shop":
    case "total_too_large":
      return { ok: false, reason: refusal.message };
    case "empty_cart":
      return { ok: false, reason: "invalid_cart" };
    default:
      return { ok: false, reason: "unavailable" };
  }
}

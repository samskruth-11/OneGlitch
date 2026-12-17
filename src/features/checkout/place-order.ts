// Placing an order, in order (the server action is only a thin wrapper):
//   1. Check the request with checkoutRequestSchema. A bad field goes back
//      to the form as a message under that field (each of the four address
//      fields has its own); a bad cart means the page is out of date. The
//      same check joins the address fields into the one text the database
//      keeps, so from here on the request holds `customer.address`.
//   2. Ask the rate limit (allow_checkout). It's its own database call and
//      commits on its own, so the attempt counts even if step 3 refuses.
//   3. create_order: one database transaction that prices the cart from
//      today's catalogue and saves the order, its lines and its delivery,
//      or gives back the order already saved for this checkout key.
//   4. Turn the database's refusal keys (unknown_product, sold_out...) into
//      a result the page can explain.
// The two database calls are passed in, so this is tested with fakes.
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

export type PlaceOrderResult =
  | ({ ok: true } & PlacedOrder)
  | {
      ok: false;
      reason: "invalid_customer";
      fieldErrors: Partial<Record<CustomerField, string>>;
    }
  // The cart no longer fits this shop: reload it and try again.
  | { ok: false; reason: "invalid_cart" | "unknown_shop" | "total_too_large" }
  | { ok: false; reason: "unknown_product" | "sold_out"; slugs: string[] }
  | { ok: false; reason: "rate_limited" }
  // This checkout key's saved order isn't this request (the cart or the
  // details changed), or is too old or out of date to pay as it is. The
  // page may start a new key, once runCheckout has made sure the saved
  // order (`previousOrderId`) wasn't paid.
  | {
      ok: false;
      reason: "checkout_key_reused";
      previousOrderId: string | null;
    }
  // Anything unexpected (the database down, a bug): "try again shortly".
  | { ok: false; reason: "unavailable" };

/** How the database says no: the key is the message, slugs in details. */
export type DatabaseRefusal = { message: string; details?: string | null };

export type OrderDatabase = {
  allowCheckout(phone: string, ip: string | null): Promise<boolean>;
  createOrder(
    request: CheckoutRequest,
  ): Promise<
    | { order: PlacedOrder; refusal: null }
    | { order: null; refusal: DatabaseRefusal }
  >;
  /**
   * A saved order's page token and what it holds, to lead a shopper to an
   * order they've paid and take just those items out of their cart.
   */
  findOrder(orderId: string): Promise<SavedOrder | null>;
};

export type SavedOrder = {
  viewToken: string;
  /** By the products' slugs today, as a cart holds them. */
  lines: { slug: string; quantity: number }[];
};

export async function placeOrder(
  input: unknown,
  clientIp: string | null,
  db: OrderDatabase,
): Promise<PlaceOrderResult> {
  const parsed = checkoutRequestSchema.safeParse(input);
  if (!parsed.success) return invalidRequest(parsed.error);
  const request = parsed.data;

  try {
    if (!(await db.allowCheckout(request.customer.phone, clientIp))) {
      return { ok: false, reason: "rate_limited" };
    }
    const { order, refusal } = await db.createOrder(request);
    return order ? { ok: true, ...order } : fromRefusal(refusal);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** The first message for each customer field; any other problem is the cart. */
function invalidRequest(error: z.ZodError): PlaceOrderResult {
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

/** create_order's refusal keys (migration create_order_function). */
export function fromRefusal(refusal: DatabaseRefusal): PlaceOrderResult {
  switch (refusal.message) {
    case "unknown_product":
    case "sold_out":
      return {
        ok: false,
        reason: refusal.message,
        slugs: (refusal.details ?? "").split(",").filter(Boolean),
      };
    case "unknown_shop":
    case "total_too_large":
      return { ok: false, reason: refusal.message };
    case "checkout_key_reused": {
      // The saved order's id (migration create_order_replay_rules).
      const id = z.uuid().safeParse(refusal.details);
      return {
        ok: false,
        reason: "checkout_key_reused",
        previousOrderId: id.success ? id.data : null,
      };
    }
    case "empty_cart":
      return { ok: false, reason: "invalid_cart" };
    default:
      return { ok: false, reason: "unavailable" };
  }
}

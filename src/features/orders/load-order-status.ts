// Reading an order's status by its link's token, for the order page and its
// status route (Step 30). Pure, with the database read passed in, so every
// path is tested with fakes; the real read is order_status(view_token)
// through the admin client.
//
// In order:
//   1. Check the token's shape (32 hex characters). Anything else is "not
//      found", without a database call: a made-up link costs nothing and
//      learns nothing.
//   2. Read the status. A database error is "unavailable": the page says it
//      couldn't load and offers to try again.
//   3. No order with this token: "not found".
//   4. Check the answer's shape against the schema. A mismatch is our bug
//      (the function and the app disagree), so it's logged and treated as
//      "unavailable" rather than shown half-right.
// Logs name the step only, never the token: it's the key to the order.
import {
  type OrderStatus,
  orderStatusSchema,
  viewTokenSchema,
} from "./order-status";

export type OrderStatusResult =
  | { kind: "found"; status: OrderStatus }
  | { kind: "not_found" }
  | { kind: "unavailable" };

/** Reads order_status(view_token): the JSON it returns, or null. */
export type ReadOrderStatus = (viewToken: string) => Promise<unknown>;

export async function loadOrderStatus(
  token: unknown,
  read: ReadOrderStatus,
): Promise<OrderStatusResult> {
  const parsedToken = viewTokenSchema.safeParse(token);
  if (!parsedToken.success) return { kind: "not_found" };

  let row: unknown;
  try {
    row = await read(parsedToken.data);
  } catch {
    console.error("order status: the database read failed");
    return { kind: "unavailable" };
  }
  if (row === null) return { kind: "not_found" };

  const status = orderStatusSchema.safeParse(row);
  if (!status.success) {
    console.error(
      "order status: the database's answer has an unexpected shape",
    );
    return { kind: "unavailable" };
  }
  return { kind: "found", status: status.data };
}

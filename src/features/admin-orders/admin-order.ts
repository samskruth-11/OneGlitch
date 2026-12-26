// One order as the orders board shows it, and the pure pieces around the
// board's database calls (orders-api.ts): checking a row's shape and
// turning a refused move into a reason. The pages are in board-cursor.ts.
//
// Rows come from the browser's Supabase client as the signed-in owner, so
// RLS (migration 20261212110000_member_orders) has already limited them to
// the owner's shops. Zod checks their shape anyway: they cross the network,
// and a schema change should fail loudly here, not as `undefined` on screen.
import { z } from "zod";
import { localizedTextSchema } from "@/features/catalog/catalogue";
import type { DeliveryStatus } from "./delivery-path";

const deliveryStatuses = [
  "placed",
  "confirmed",
  "packed",
  "out_for_delivery",
  "delivered",
  "cancelled",
] as const satisfies readonly DeliveryStatus[];

const deliverySchema = z.object({
  status: z.enum(deliveryStatuses),
  address: z.string(),
  updated_at: z.string(),
});

/**
 * Why a paid order's money went back: the shop cancelled it, or the shopper
 * replaced the checkout with a newer one and this payment came in late
 * (Razorpay took it; it was refunded at once). Null: not refunded.
 */
export type RefundReason = "cancelled" | "replaced";

const paymentSchema = z.object({
  refund_reason: z.enum(["cancelled", "replaced"]).nullable(),
});

export const orderRowSchema = z.object({
  id: z.uuid(),
  created_at: z.string(),
  // The order's own copy of its payment's paid time (a trigger keeps it;
  // never changed once set). The board lists only orders that have one.
  paid_at: z.string().nullable(),
  customer_name: z.string(),
  customer_phone: z.string(),
  total_paise: z.number().int(),
  // One delivery per order (its primary key is order_id). PostgREST returns
  // an embedded one-to-one row as an object (seen live for payments), but a
  // list when it can't tell: accept both.
  deliveries: z.union([deliverySchema, z.array(deliverySchema).length(1)]),
  // At most one payment per order (unique order_id). Embedded as an object
  // (seen live), a list when PostgREST can't tell, or null if none is seen.
  payments: z.union([paymentSchema, z.array(paymentSchema).max(1)]).nullable(),
  order_items: z.array(
    z.object({
      product_name: localizedTextSchema,
      qty: z.number().int(),
      unit_price_paise: z.number().int(),
    }),
  ),
});

export type AdminOrder = {
  id: string;
  placedAt: string;
  paidAt: string | null;
  customer: { name: string; phone: string };
  address: string;
  status: DeliveryStatus;
  statusChangedAt: string;
  /** Refunded, and why; null when the money is with the shop. */
  refund: RefundReason | null;
  totalPaise: number;
  lines: { name: z.infer<typeof localizedTextSchema>; quantity: number }[];
};

export function toAdminOrder(row: unknown): AdminOrder {
  const r = orderRowSchema.parse(row);
  const delivery = Array.isArray(r.deliveries)
    ? r.deliveries[0]!
    : r.deliveries;
  const payment = Array.isArray(r.payments) ? r.payments[0] : r.payments;
  return {
    id: r.id,
    placedAt: r.created_at,
    paidAt: r.paid_at,
    refund: payment?.refund_reason ?? null,
    customer: { name: r.customer_name, phone: r.customer_phone },
    address: delivery.address,
    status: delivery.status,
    statusChangedAt: delivery.updated_at,
    totalPaise: r.total_paise,
    lines: r.order_items
      .map((i) => ({ name: i.product_name, quantity: i.qty }))
      .sort((a, b) => (a.name.en ?? "").localeCompare(b.name.en ?? "")),
  };
}

// The board's second read starts from the deliveries (board-read.ts,
// readWaiting): a delivery row with its order inside it, the other way
// round from a page's rows.
const waitingRowSchema = deliverySchema.extend({
  orders: z.union([
    orderRowSchema.omit({ deliveries: true }),
    z.array(orderRowSchema.omit({ deliveries: true })).length(1),
  ]),
});

/** A delivery row with its order embedded, as the same AdminOrder. */
export function toWaitingOrder(row: unknown): AdminOrder {
  const { orders, ...delivery } = waitingRowSchema.parse(row);
  const order = Array.isArray(orders) ? orders[0]! : orders;
  return toAdminOrder({ ...order, deliveries: delivery });
}

/**
 * The shop's private Realtime topic. The same text as the database's
 * public.shop_topic() (migration 20261212113000_shop_signal).
 */
export const shopTopic = (shopId: string) => `shop:${shopId}`;

export type MoveRefusal = "not-allowed" | "not-paid" | "stale" | "failed";

/**
 * Why the database refused a move. The trigger tags its two refusals with a
 * hint (migration 20261212110000_member_orders). No row back ("stale")
 * means the order wasn't in the status the owner saw any more (someone else
 * moved it), or RLS hid it, or it's gone: in each case the board is out of
 * date, and it refetches.
 */
export function moveRefusal(error: {
  code?: string;
  hint?: string | null;
}): MoveRefusal {
  if (error.hint === "delivery_move_not_allowed") return "not-allowed";
  if (error.hint === "delivery_not_paid") return "not-paid";
  // PostgREST: .single() found no row.
  if (error.code === "PGRST116") return "stale";
  return "failed";
}

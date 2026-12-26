// An order's status as the order page shows it (Step 30): the shape our
// server reads from order_status(view_token), and where along the way the
// order is. Plain types and pure functions, so they're tested without a
// database or a browser.
//
// The steps a shopper sees: placed → paid → confirmed → packed → out for
// delivery → delivered. "Placed" is always done; "paid" comes from the
// payment (the webhook marks it); the rest come from the delivery's status,
// which shop members move in the admin (Day 6, Step 32). While the payment
// isn't paid, the page says it's being confirmed, never "failed": Razorpay's
// window may have said "successful" a few seconds before the webhook lands
// (DECISIONS 2026-12-11, "Payments").
import { z } from "zod";
import { localizedTextSchema } from "@/features/catalog/catalogue";
import { Constants } from "@/lib/supabase/database.types";

const { delivery_status, payment_status } = Constants.public.Enums;

/** The order link's key: 32 lowercase hex characters (a database CHECK). */
export const viewTokenSchema = z.string().regex(/^[0-9a-f]{32}$/);

export const orderStatusSchema = z.object({
  orderId: z.uuid(),
  shop: z.object({ slug: z.string(), name: z.string() }),
  placedAt: z.iso.datetime({ offset: true }),
  totalPaise: z.number().int().positive(),
  /** null when the payment never started. */
  payment: z.enum(payment_status).nullable(),
  delivery: z.enum(delivery_status),
  /**
   * Why the payment was refunded (payments.refund_reason): the shop
   * cancelled the order, or the payment came through on a checkout already
   * replaced by a newer one. Missing or null: not refunded.
   */
  refund: z.enum(["cancelled", "replaced"]).nullish(),
  /** When the status last moved. */
  updatedAt: z.iso.datetime({ offset: true }),
  lines: z.array(
    z.object({
      name: localizedTextSchema,
      quantity: z.number().int().positive(),
    }),
  ),
});

export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const ORDER_STEPS = [
  "placed",
  "paid",
  "confirmed",
  "packed",
  "out_for_delivery",
  "delivered",
] as const;

export type OrderStep = (typeof ORDER_STEPS)[number];

export type OrderProgress =
  | { kind: "cancelled" }
  /** Cancelled by the shop after it was paid; the payment was refunded. */
  | { kind: "refunded" }
  /** A checkout the shopper replaced; its late payment was refunded. */
  | { kind: "replaced" }
  | { kind: "payment_failed" }
  | {
      kind: "progress";
      /** The furthest step done: what the page's heading says. */
      current: OrderStep;
      steps: { step: OrderStep; done: boolean }[];
      /** Not paid yet: the page says "confirming your payment". */
      confirmingPayment: boolean;
    };

/** How far each delivery status has got, as steps after "paid". */
const DELIVERY_STEPS: Record<OrderStatus["delivery"], readonly OrderStep[]> = {
  placed: [],
  confirmed: ["confirmed"],
  packed: ["confirmed", "packed"],
  out_for_delivery: ["confirmed", "packed", "out_for_delivery"],
  delivered: ["confirmed", "packed", "out_for_delivery", "delivered"],
  cancelled: [],
};

export function orderProgress(status: OrderStatus): OrderProgress {
  if (status.delivery === "cancelled") {
    if (status.refund === "replaced") return { kind: "replaced" };
    if (status.refund === "cancelled") return { kind: "refunded" };
    return { kind: "cancelled" };
  }
  // A failed payment matters only until the shop moves the order on (the
  // shopper may have paid on a second try; the webhook then marks it paid).
  if (status.payment === "failed" && status.delivery === "placed") {
    return { kind: "payment_failed" };
  }

  const paid = status.payment === "paid";
  const done = new Set<OrderStep>([
    "placed",
    ...DELIVERY_STEPS[status.delivery],
  ]);
  if (paid) done.add("paid");

  const steps = ORDER_STEPS.map((step) => ({ step, done: done.has(step) }));
  const current = steps.findLast((s) => s.done)?.step ?? "placed";
  return { kind: "progress", current, steps, confirmingPayment: !paid };
}

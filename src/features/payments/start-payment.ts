// Starting the payment for a saved order: what the Pay button opens.
// Pure, with its database and Razorpay calls passed in, so every path is
// tested with fakes.
//
// In order:
//   1. The order already has a payments row (a retry, a refresh, a second
//      tap): paid → say so; otherwise reuse its Razorpay order. Razorpay
//      takes several attempts on one order (a failed UPI try, then a card).
//   2. No row yet: ask Razorpay for an order (our order id as the receipt),
//      then save the row. Saving skips a row another tap saved first
//      (payments.order_id is unique), so the row is read back and that one
//      is used.
//   3. Razorpay refuses (it already has an order with this receipt, from a
//      tap that hasn't saved its row yet) or doesn't answer: read the row
//      once more; if it's still not there, "unavailable" (try again).
// The amount always comes from the order the database priced, never from
// the browser. A saved row whose amount differs from the order's total is
// treated as a fault, not paid against.
import type { RazorpayOrderResult } from "./server/razorpay";

export type PaymentRow = {
  razorpayOrderId: string;
  amountPaise: number;
  status: "created" | "paid" | "failed";
  /**
   * The capture window the Razorpay order was made with; null for orders
   * made before 24 Dec 2026 (Razorpay's default, up to 3 days).
   */
  captureMinutes: number | null;
};

export type PaymentStore = {
  find(orderId: string): Promise<PaymentRow | null>;
  /** Insert; does nothing if the order already has a row. */
  save(row: {
    orderId: string;
    razorpayOrderId: string;
    amountPaise: number;
    captureMinutes: number;
  }): Promise<void>;
};

export type StartPaymentDeps = {
  store: PaymentStore;
  createRazorpayOrder(input: {
    amountPaise: number;
    receipt: string;
  }): Promise<RazorpayOrderResult>;
};

export type PaymentStart =
  | {
      kind: "pay";
      razorpayOrderId: string;
      amountPaise: number;
      captureMinutes: number | null;
    }
  | { kind: "paid" }
  | { kind: "unavailable" };

export async function startPayment(
  order: { orderId: string; totalPaise: number },
  { store, createRazorpayOrder }: StartPaymentDeps,
): Promise<PaymentStart> {
  try {
    const existing = await store.find(order.orderId);
    if (existing) return fromRow(existing, order.totalPaise);

    const created = await createRazorpayOrder({
      amountPaise: order.totalPaise,
      receipt: order.orderId,
    });
    if (created.ok) {
      await store.save({
        orderId: order.orderId,
        razorpayOrderId: created.order.id,
        amountPaise: created.order.amountPaise,
        captureMinutes: created.order.captureMinutes,
      });
    }
    const saved = await store.find(order.orderId);
    return saved ? fromRow(saved, order.totalPaise) : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

function fromRow(row: PaymentRow, totalPaise: number): PaymentStart {
  if (row.status === "paid") return { kind: "paid" };
  if (row.amountPaise !== totalPaise) return { kind: "unavailable" };
  return {
    kind: "pay",
    razorpayOrderId: row.razorpayOrderId,
    amountPaise: row.amountPaise,
    captureMinutes: row.captureMinutes,
  };
}

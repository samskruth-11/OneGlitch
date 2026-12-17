import "server-only";

// Asking Razorpay what has happened on one of its orders: has anyone paid,
// or is a payment on its way? Used before a checkout gives up on a saved
// order (../earlier-payment.ts): our database learns of a payment only when
// the webhook arrives, and a shopper can approve a payment in their UPI app
// and be back on the page before that.
//
// Facts from Razorpay's docs (docs/api/orders/fetch-payments and
// docs/payments/payments, read 15 Dec 2026): GET /v1/orders/{id}/payments,
// HTTP Basic auth (key id : secret), answers { entity: "collection", count,
// items: [payment, …] }. A payment's `status` is one of:
//   created     details sent to Razorpay, not processed yet
//   authorized  the bank has taken the money; captured next
//   captured    complete
//   failed      an unsuccessful try (any debit is returned by the bank)
//   refunded    captured, then refunded
// A wrong id or wrong keys is a 400 with { error: { code, … } }. The docs
// don't say what a UPI request waiting for approval looks like; "created" is
// the nearest, so it's read as "on its way".
//
// Never throws. Logs only the HTTP status and Razorpay's error code.
import { z } from "zod";
import type { RazorpayKeys } from "@/lib/env/razorpay";
import { RAZORPAY_ORDERS_URL, RAZORPAY_TIMEOUT_MS } from "./razorpay";

/** What the payments on one Razorpay order add up to. */
export type OrderPaymentsState =
  /** The money has been taken (captured, or authorized and about to be). */
  | "paid"
  /** A payment started in the last 20 minutes hasn't finished either way. */
  | "in_progress"
  /** No payment, or only failed, refunded or long-abandoned ones. */
  | "none";

export type OrderPaymentsResult =
  { ok: true; state: OrderPaymentsState } | { ok: false };

type Options = {
  keys: RazorpayKeys;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
};

const replySchema = z.object({
  items: z.array(
    z.object({
      status: z.string().max(40),
      // Unix seconds, as Razorpay sends it; absent → treated as "just now".
      created_at: z.number().int().positive().optional(),
    }),
  ),
});

const errorSchema = z.object({
  error: z.object({ code: z.string().max(80) }),
});

/**
 * How long an unfinished payment counts as "on its way". A try the shopper
 * walked away from (a UPI request never approved, a card form closed) can
 * sit in "created"; Razorpay's docs don't say for how long. Without a limit
 * it would refuse that shopper's changed cart for ever: the checkout key no
 * longer expires in the browser (checkout-key.ts). A choice, not a fact
 * from the docs: DECISIONS 2026-12-15.
 */
export const UNFINISHED_FOR_MS = 20 * 60 * 1000;

/**
 * Pure: an order's payments → one state. A status this code doesn't know
 * counts like "created": when unsure, the shopper waits; they're never sent
 * on to pay a second time while a payment might still land.
 */
export function paymentsState(
  payments: readonly { status: string; created_at?: number }[],
  nowMs = Date.now(),
): OrderPaymentsState {
  if (
    payments.some((p) => p.status === "captured" || p.status === "authorized")
  )
    return "paid";
  const unfinished = payments.some(
    (p) =>
      p.status !== "failed" &&
      p.status !== "refunded" &&
      (p.created_at === undefined ||
        nowMs - p.created_at * 1000 < UNFINISHED_FOR_MS),
  );
  return unfinished ? "in_progress" : "none";
}

export async function fetchOrderPayments(
  razorpayOrderId: string,
  { keys, fetch = globalThis.fetch, timeoutMs = RAZORPAY_TIMEOUT_MS }: Options,
): Promise<OrderPaymentsResult> {
  // The id goes into the URL: only what Razorpay's order ids look like.
  if (!/^order_[A-Za-z0-9]+$/.test(razorpayOrderId)) return { ok: false };

  let response: Response;
  try {
    response = await fetch(
      `${RAZORPAY_ORDERS_URL}/${razorpayOrderId}/payments`,
      {
        headers: {
          Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      },
    );
  } catch {
    // Offline, DNS, TLS, or the timeout.
    console.error("razorpay: fetch order payments failed (no response)");
    return { ok: false };
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = errorSchema.safeParse(body).data?.error.code ?? "unknown";
    console.error(
      `razorpay: fetch order payments failed (${response.status} ${code})`,
    );
    return { ok: false };
  }

  const reply = replySchema.safeParse(body);
  if (!reply.success) {
    console.error("razorpay: fetch order payments failed (unexpected reply)");
    return { ok: false };
  }
  return {
    ok: true,
    state: paymentsState(reply.data.items),
  };
}

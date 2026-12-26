import "server-only";

// Asking Razorpay what has happened on one of its orders: has anyone paid,
// or is a payment on its way? Used before a checkout gives up on a saved
// order (../earlier-payment.ts): our database learns of a payment only when
// the webhook arrives, and a shopper can approve a payment in their UPI app
// and be back on the page before that.
//
// Facts from Razorpay's docs (docs/api/orders/fetch-payments,
// docs/payments/payments, docs/payments/orders and
// docs/payments/payments/late-authorisation, read 15 and 24 Dec 2026):
// GET /v1/orders/{id}/payments, HTTP Basic auth (key id : secret), answers
// { entity: "collection", count, items: [payment, …] }. A payment's
// `status` is one of:
//   created     details sent to Razorpay, not processed yet
//   authorized  the bank has taken the money; NOT yet ours: Razorpay
//               captures it (we ask for that within 12 minutes,
//               razorpay.ts) or refunds it
//   captured    complete: the order is paid
//   failed      unsuccessful so far. A "failed" try can still become
//               authorised later ("late authorisation": Razorpay marks a
//               payment with no bank answer failed after 10 minutes and
//               keeps asking the bank for days)
//   refunded    captured, then refunded
// A wrong id or wrong keys is a 400 with { error: { code, … } }. The docs
// don't say what a UPI request waiting for approval looks like; "created" is
// the nearest, so it's read as "on its way".
//
// What that means for a checkout (paymentsState): only "captured" is paid.
// Any other try that started less than IN_FLIGHT_MS ago (Razorpay's
// 12-minute capture window and 3 minutes' margin) could still be captured,
// so it counts as in progress, "failed" included. Older than that, nothing
// on the order can be captured any more: an authorisation then is refunded
// by Razorpay, so the order may be replaced. (Until 24 Dec 2026
// "authorized" counted as paid and "failed" as finished: the review of 17
// Dec found both wrong.)
//
// Never throws. Logs only the HTTP status and Razorpay's error code.
import { z } from "zod";
import type { RazorpayKeys } from "@/lib/env/razorpay";
import {
  CAPTURE_WINDOW_MINUTES,
  RAZORPAY_ORDERS_URL,
  RAZORPAY_TIMEOUT_MS,
} from "./razorpay";

/** What the payments on one Razorpay order add up to. */
export type OrderPaymentsState =
  /** A payment was captured: the order is paid. */
  | "paid"
  /** A try started in the last IN_FLIGHT_MS could still be captured. */
  | "in_progress"
  /** No payment, or only refunded ones and ones too old to be captured. */
  | "none";

export type OrderPaymentsResult =
  | {
      ok: true;
      state: OrderPaymentsState;
      /**
       * A payment is authorised and not captured yet (within the capture
       * window): the shopper's money is held, the capture is on its way,
       * and Razorpay takes no other payment on this order meanwhile.
       */
      authorized: boolean;
    }
  | { ok: false };

type Options = {
  keys: RazorpayKeys;
  /** The Razorpay order's capture window (null: Razorpay's default). */
  captureMinutes?: number | null;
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
  error: z.object({
    code: z.string().max(80),
    description: z.string().max(500).optional(),
    field: z.string().max(80).nullable().optional(),
  }),
});

/**
 * Razorpay doesn't know this order id (docs/errors: a 400
 * BAD_REQUEST_ERROR "The id provided does not exist", field "id"; a 404
 * too). Nothing can ever be paid on an order Razorpay doesn't have, so the
 * checkout may replace it: otherwise a Razorpay order from another account
 * or key, or one never really made, would hold its cart, and its phone at
 * that shop, for ever. Wrong keys (401), 5xx, timeouts and odd replies
 * still fail closed.
 */
function orderUnknown(status: number, body: unknown): boolean {
  if (status === 404) return true;
  if (status !== 400) return false;
  const error = errorSchema.safeParse(body).data?.error;
  return (
    error?.field === "id" || /does not exist/i.test(error?.description ?? "")
  );
}

/**
 * How long after a payment starts it could still be captured: Razorpay's
 * capture window for our orders and 3 minutes for clocks and slow answers.
 */
export const IN_FLIGHT_MS = (CAPTURE_WINDOW_MINUTES + 3) * 60 * 1000;

/**
 * Razorpay's default capture window, for Razorpay orders made before our
 * own (payments.capture_minutes null): an authorised payment can still be
 * captured for up to 3 days (docs/payments/payments/capture-settings).
 */
export const DEFAULT_CAPTURE_MS = 3 * 24 * 60 * 60 * 1000;

type Payment = { status: string; created_at?: number };

/** Started less than `ms` ago (no start time counts as just now). */
const within = (p: Payment, ms: number, nowMs: number) =>
  p.created_at === undefined || nowMs - p.created_at * 1000 < ms;

/**
 * Pure: an order's payments → one state. A status this code doesn't know
 * counts like "created": when unsure, the shopper waits; they're never sent
 * on to pay a second time while a payment might still land.
 * `captureMinutes` is the Razorpay order's capture window (null: made with
 * Razorpay's default). With the default, an authorised payment counts as
 * in progress for 3 days, since it can still be captured; other tries keep
 * the 15 minutes (a late authorisation of a failed try on such an order is
 * a risk accepted for orders made before 24 Dec 2026).
 */
export function paymentsState(
  payments: readonly Payment[],
  nowMs = Date.now(),
  captureMinutes: number | null = CAPTURE_WINDOW_MINUTES,
): OrderPaymentsState {
  if (payments.some((p) => p.status === "captured")) return "paid";
  if (hasAuthorized(payments, nowMs, captureMinutes)) return "in_progress";
  const horizon =
    captureMinutes === null ? IN_FLIGHT_MS : (captureMinutes + 3) * 60_000;
  const inFlight = payments.some(
    (p) => p.status !== "refunded" && within(p, horizon, nowMs),
  );
  return inFlight ? "in_progress" : "none";
}

export async function fetchOrderPayments(
  razorpayOrderId: string,
  {
    keys,
    captureMinutes = CAPTURE_WINDOW_MINUTES,
    fetch = globalThis.fetch,
    timeoutMs = RAZORPAY_TIMEOUT_MS,
  }: Options,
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
    if (orderUnknown(response.status, body)) {
      console.error(
        `razorpay: order not found (${response.status} ${code}): nothing can be paid on it`,
      );
      return { ok: true, state: "none", authorized: false };
    }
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
  const now = Date.now();
  return {
    ok: true,
    state: paymentsState(reply.data.items, now, captureMinutes),
    authorized: hasAuthorized(reply.data.items, now, captureMinutes),
  };
}

/**
 * Pure: an authorised payment that Razorpay may still capture: within the
 * order's capture window (and 3 minutes), or Razorpay's 3-day default for
 * orders made without one.
 */
export function hasAuthorized(
  payments: readonly Payment[],
  nowMs = Date.now(),
  captureMinutes: number | null = CAPTURE_WINDOW_MINUTES,
): boolean {
  const horizon =
    captureMinutes === null
      ? DEFAULT_CAPTURE_MS
      : (captureMinutes + 3) * 60_000;
  return payments.some(
    (p) => p.status === "authorized" && within(p, horizon, nowMs),
  );
}

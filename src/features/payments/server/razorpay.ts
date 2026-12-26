import "server-only";

// Razorpay's Orders API, called with plain fetch (DECISIONS 2026-12-10,
// "Payments"). Facts from Razorpay's docs (docs/api/orders/create, read
// 10 Dec 2026): POST /v1/orders with HTTP Basic auth (key id : secret),
// JSON body { amount (paise, integer, at least 100), currency, receipt (up
// to 40 ASCII characters, unique per account) }; every error is a 400 with
// { error: { code, description, ... } }, wrong keys included.
//
// createRazorpayOrder, in order:
//   1. Refuses an amount Razorpay would refuse (not whole paise, under ₹1)
//      without calling it.
//   2. Sends the request with a timeout, so a slow Razorpay can't hold the
//      shopper's request open.
//   3. Checks the reply's shape and that the amount is the one asked for.
// Results: ok with Razorpay's order; "rejected" (Razorpay said no: a 4xx,
// such as wrong keys or a receipt already used); "unavailable" (network,
// timeout, a 5xx or a reply we don't understand). Never throws.
// Our order id is the receipt, so asking twice for one order is refused by
// Razorpay itself; the caller then reads the saved payments row.
//
// Capture window (docs/payments/payments/capture-settings/api, read 24 Dec
// 2026): `payment.capture: "automatic"` with `capture_options`, in minutes.
// A payment authorised within `automatic_expiry_period` of its start is
// captured by Razorpay; one authorised later (a "late authorisation": the
// bank answers after the shopper gave up, which Razorpay keeps asking about
// for days) is not captured, and is refunded once `manual_expiry_period`
// has passed (we never capture by hand, so both are 12, the smallest
// allowed). So nothing on one of our Razorpay orders can turn into money
// kept more than 12 minutes after a payment started. The checkout relies
// on that before it replaces an order (CAPTURE_WINDOW_MINUTES, and the
// 15 minutes in the database's checkout_flight).
// Logs only the HTTP status and Razorpay's error code: never the keys, the
// amount or anything about the shopper.
import { z } from "zod";
import type { RazorpayKeys } from "@/lib/env/razorpay";

export const RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders";
/** Razorpay's smallest order: ₹1. */
export const MIN_AMOUNT_PAISE = 100;
/** Long enough for a slow mobile network, short of the function's limit. */
export const RAZORPAY_TIMEOUT_MS = 10_000;
/** Minutes after a payment starts during which Razorpay may capture it. */
export const CAPTURE_WINDOW_MINUTES = 12;

/** The order's capture settings (see the top of this file). */
const CAPTURE = {
  capture: "automatic",
  capture_options: {
    automatic_expiry_period: CAPTURE_WINDOW_MINUTES,
    manual_expiry_period: CAPTURE_WINDOW_MINUTES,
    refund_speed: "normal",
  },
} as const;

export type RazorpayOrder = {
  id: string;
  amountPaise: number;
  /** The capture window it was made with (saved on the payments row). */
  captureMinutes: number;
};

export type RazorpayOrderResult =
  | { ok: true; order: RazorpayOrder }
  | { ok: false; reason: "rejected" | "unavailable" };

type Options = {
  keys: RazorpayKeys;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
};

const replySchema = z.object({
  id: z.string().regex(/^order_[A-Za-z0-9]+$/),
  amount: z.number().int(),
  currency: z.literal("INR"),
});

const errorSchema = z.object({
  error: z.object({ code: z.string().max(80) }),
});

export async function createRazorpayOrder(
  { amountPaise, receipt }: { amountPaise: number; receipt: string },
  { keys, fetch = globalThis.fetch, timeoutMs = RAZORPAY_TIMEOUT_MS }: Options,
): Promise<RazorpayOrderResult> {
  if (!Number.isInteger(amountPaise) || amountPaise < MIN_AMOUNT_PAISE) {
    return { ok: false, reason: "rejected" };
  }

  let response: Response;
  try {
    response = await fetch(RAZORPAY_ORDERS_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt,
        payment: CAPTURE,
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch {
    // Offline, DNS, TLS, or the timeout.
    console.error("razorpay: create order failed (no response)");
    return { ok: false, reason: "unavailable" };
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = errorSchema.safeParse(body).data?.error.code ?? "unknown";
    console.error(`razorpay: create order failed (${response.status} ${code})`);
    return {
      ok: false,
      reason: response.status < 500 ? "rejected" : "unavailable",
    };
  }

  const reply = replySchema.safeParse(body);
  if (!reply.success || reply.data.amount !== amountPaise) {
    console.error("razorpay: create order failed (unexpected reply)");
    return { ok: false, reason: "unavailable" };
  }
  return {
    ok: true,
    order: {
      id: reply.data.id,
      amountPaise,
      captureMinutes: CAPTURE_WINDOW_MINUTES,
    },
  };
}

import "server-only";

// Asking Razorpay about one payment: has it been captured? Used when the
// payment window says a payment went through (../confirm-payment.ts): the
// window's success means the bank authorised it, not that Razorpay has
// captured it, and only a capture makes the order paid.
//
// Facts from Razorpay's docs (docs/api/payments/fetch-with-id and
// docs/payments/payments, read 24 Dec 2026): GET /v1/payments/{id}, HTTP
// Basic auth, answers the payment with `status` (created, authorized,
// captured, refunded, failed) and `order_id`. Errors are 4xx with
// { error: { code } }.
//
// Never throws. Logs only the HTTP status and Razorpay's error code.
import { z } from "zod";
import type { RazorpayKeys } from "@/lib/env/razorpay";
import { RAZORPAY_TIMEOUT_MS } from "./razorpay";

const PAYMENTS_URL = "https://api.razorpay.com/v1/payments";

export type PaymentStatusResult =
  { ok: true; status: string; razorpayOrderId: string | null } | { ok: false };

type Options = {
  keys: RazorpayKeys;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
};

const replySchema = z.object({
  status: z.string().max(40),
  order_id: z.string().max(80).nullable().optional(),
});

const errorSchema = z.object({
  error: z.object({ code: z.string().max(80) }),
});

export async function fetchPaymentStatus(
  razorpayPaymentId: string,
  { keys, fetch = globalThis.fetch, timeoutMs = RAZORPAY_TIMEOUT_MS }: Options,
): Promise<PaymentStatusResult> {
  // The id goes into the URL: only what Razorpay's payment ids look like.
  if (!/^pay_[A-Za-z0-9]+$/.test(razorpayPaymentId)) return { ok: false };

  let response: Response;
  try {
    response = await fetch(`${PAYMENTS_URL}/${razorpayPaymentId}`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}`,
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch {
    console.error("razorpay: fetch payment failed (no response)");
    return { ok: false };
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = errorSchema.safeParse(body).data?.error.code ?? "unknown";
    console.error(
      `razorpay: fetch payment failed (${response.status} ${code})`,
    );
    return { ok: false };
  }
  const reply = replySchema.safeParse(body);
  if (!reply.success) {
    console.error("razorpay: fetch payment failed (unexpected reply)");
    return { ok: false };
  }
  return {
    ok: true,
    status: reply.data.status,
    razorpayOrderId: reply.data.order_id ?? null,
  };
}

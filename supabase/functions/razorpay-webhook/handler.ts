// The Razorpay webhook without its runtime: everything the Edge Function
// does with a request, given the webhook secret and a way to record the
// event (index.ts passes the database call). No imports, so the same code
// runs under Deno (deployed) and Node (Vitest).
//
// In order:
//   1. Only POST. No secret configured → 503, so Razorpay retries once it's
//      set. A body over MAX_BODY_BYTES → 413.
//   2. x-razorpay-signature must be the hex HMAC-SHA256 of the raw body
//      bytes with the webhook secret (Razorpay's docs), compared in
//      constant time. Missing or wrong → 401, and nothing is recorded.
//   3. x-razorpay-event-id must be there, and the body JSON with an `event`
//      name. Payment events carry payload.payment.entity: id (pay_…),
//      order_id (order_…, can be missing) and amount (whole paise).
//      Anything else → 400. The event's own created_at (Unix seconds) is
//      passed on as the capture time: Razorpay's payment entity has no
//      capture time, only when the payment was created. A missing or odd
//      created_at gives null (the database uses now()), never a refusal.
//   4. recordEvent (the database function record_razorpay_event) → 200 with
//      its answer ("paid", "duplicate"...). A database error → 500, so
//      Razorpay delivers the event again later. A capture that matches no
//      order ("unknown_order", "amount_mismatch", "second_payment") is kept
//      in unmatched_payment_events for a person to review, so a 200 is right
//      there too: another delivery would change nothing. A capture on an
//      order the shop had already cancelled ("paid_after_cancel") is kept
//      too, recorded as refunded, and queues the refund email, not a
//      receipt (migration paid_after_cancel). So does a capture on a
//      checkout that was already replaced by a newer one
//      ("paid_after_close"), whose order is also cancelled so the shop
//      never packs it (migration paid_after_close).
//   5. A payment.captured that answered "paid" has queued its receipt in the
//      email outbox (same transaction). sendReceiptNow sends it straight
//      away so the shopper doesn't wait for the sweep; whatever happens to
//      that send, the answer is 200: the receipt waits in the outbox, and
//      the email-outbox function retries it (migration email_outbox).
//      Razorpay's redelivery no longer has anything to do with emails.
// Logs: the event type and the outcome only, never the body: it holds the
// shopper's contact details.

export const MAX_BODY_BYTES = 64 * 1024;
export const SIGNATURE_HEADER = "x-razorpay-signature";
export const EVENT_ID_HEADER = "x-razorpay-event-id";

export type RazorpayEvent = {
  eventId: string;
  type: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  amountPaise: number | null;
  /** When Razorpay made the event (ISO 8601), for payment events; or null. */
  occurredAt: string | null;
};

export type WebhookDeps = {
  secret: string | undefined;
  recordEvent: (event: RazorpayEvent) => Promise<string>;
  /** Sends the order's queued receipt now (outbox.ts deliver). */
  sendReceiptNow?: (razorpayOrderId: string) => Promise<void>;
  log?: (line: string) => void;
};

export async function handleRazorpayWebhook(
  request: Request,
  { secret, recordEvent, sendReceiptNow, log = console.log }: WebhookDeps,
): Promise<Response> {
  if (request.method !== "POST") return reply(405, "method_not_allowed");
  if (!secret) {
    log("razorpay-webhook: RAZORPAY_WEBHOOK_SECRET is not set");
    return reply(503, "not_configured");
  }
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return reply(413, "too_large");
  }
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > MAX_BODY_BYTES) return reply(413, "too_large");

  const signature = request.headers.get(SIGNATURE_HEADER)?.toLowerCase();
  if (!signature || !/^[0-9a-f]{64}$/.test(signature)) {
    return reply(401, "bad_signature");
  }
  if (!equalInConstantTime(await razorpaySignature(secret, raw), signature)) {
    return reply(401, "bad_signature");
  }

  const event = parseEvent(
    request.headers.get(EVENT_ID_HEADER),
    new TextDecoder().decode(raw),
  );
  if (!event) return reply(400, "bad_event");

  let outcome: string;
  try {
    outcome = await recordEvent(event);
    log(`razorpay-webhook: ${event.type} → ${outcome}`);
  } catch {
    log(`razorpay-webhook: ${event.type} not recorded (database error)`);
    return reply(500, "not_recorded");
  }

  const orderId = event.razorpayOrderId;
  if (
    sendReceiptNow &&
    event.type === "payment.captured" &&
    outcome === "paid" &&
    orderId
  ) {
    await sendReceiptNow(orderId).catch(() => {
      log("razorpay-webhook: receipt left for the outbox sweep (error)");
    });
  }
  return reply(200, outcome);
}

/** Hex HMAC-SHA256 of the raw body with the webhook secret. */
export async function razorpaySignature(
  secret: string,
  body: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, body));
  return Array.from(mac, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Same length strings, compared without stopping at the first difference. */
function equalInConstantTime(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseEvent(
  eventId: string | null,
  body: string,
): RazorpayEvent | null {
  if (!eventId || !/^[A-Za-z0-9_-]{1,100}$/.test(eventId)) return null;
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isObject(json)) return null;
  const type = json.event;
  if (typeof type !== "string" || !/^[a-z_.]{1,100}$/.test(type)) return null;

  const none = { razorpayOrderId: null, razorpayPaymentId: null };
  if (!type.startsWith("payment.")) {
    return { eventId, type, ...none, amountPaise: null, occurredAt: null };
  }

  const payload = isObject(json.payload) ? json.payload : null;
  const payment = payload && isObject(payload.payment) ? payload.payment : null;
  const entity = payment && isObject(payment.entity) ? payment.entity : null;
  if (!entity) return null;
  const { id, order_id: orderId, amount } = entity;
  if (typeof id !== "string" || !/^pay_[A-Za-z0-9]+$/.test(id)) return null;
  if (
    orderId != null &&
    (typeof orderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(orderId))
  ) {
    return null;
  }
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1) {
    return null;
  }
  return {
    eventId,
    type,
    razorpayOrderId: orderId ?? null,
    razorpayPaymentId: id,
    amountPaise: amount,
    occurredAt: unixSecondsToIso(json.created_at),
  };
}

// 2001-09-09 to 2286-11-20: ten-digit Unix seconds. Anything else (a
// string, milliseconds, a fraction) isn't Razorpay's format.
const MIN_UNIX_SECONDS = 1_000_000_000;
const MAX_UNIX_SECONDS = 9_999_999_999;

/** Razorpay's Unix seconds as ISO 8601, or null if it isn't that. */
export function unixSecondsToIso(value: unknown): string | null {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < MIN_UNIX_SECONDS ||
    value > MAX_UNIX_SECONDS
  ) {
    return null;
  }
  return new Date(value * 1000).toISOString();
}

function reply(status: number, outcome: string): Response {
  return Response.json({ outcome }, { status });
}

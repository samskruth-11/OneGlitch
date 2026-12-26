// Sending one email through Resend's API with a plain fetch (no SDK, so it
// runs unchanged in Deno and in Vitest). Read from Resend's docs on 11 Dec
// 2026 (api-reference/emails/send-email, errors, rate-limit,
// dashboard/emails/idempotency-keys):
//   - POST https://api.resend.com/emails, `Authorization: Bearer <key>`, JSON.
//   - `Idempotency-Key` (1–256 characters), kept 24 hours: the same key with
//     the same body returns the first answer and sends nothing; the same key
//     with a different body is 409 invalid_idempotent_request.
//   - Success is `{ id }`. The docs don't give the status code, so any 2xx
//     with an id counts.
//   - Errors are `{ name, message }`. Worth retrying (their suggested
//     actions): rate_limit_exceeded, concurrent_idempotent_requests,
//     resource_locked, and 5xx. Everything else needs a change first (a key,
//     the domain, the request, the quota), so retrying won't help. A 429
//     whose body carries no name (not Resend's JSON) is retried too.
// Never throws: the caller gets sent, retry or failed with a short code,
// safe to log (no address, no key).

export const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

const RETRY_NAMES = new Set([
  "rate_limit_exceeded",
  "concurrent_idempotent_requests",
  "resource_locked",
]);

export type EmailMessage = {
  /** `"Name" <address>`; the domain must be verified in Resend. */
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
};

export type SendOutcome =
  { status: "sent"; id: string } | { status: "retry" | "failed"; code: string };

export async function sendWithResend(
  apiKey: string,
  message: EmailMessage,
  fetchFn: typeof fetch = fetch,
): Promise<SendOutcome> {
  const { from, to, subject, html, text, idempotencyKey } = message;
  let response: Response;
  try {
    response = await fetchFn(RESEND_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { status: "retry", code: "network" };
  }

  const body = await response.json().catch(() => null);
  if (response.ok) {
    const id = isObject(body) && typeof body.id === "string" ? body.id : null;
    return id ? { status: "sent", id } : { status: "retry", code: "bad_reply" };
  }
  const name =
    isObject(body) && typeof body.name === "string" ? body.name : null;
  const code = name ?? `http_${response.status}`;
  // A 429 is "slow down" (retry) or a used-up quota (don't): the name says
  // which. With no name to read, it's taken as "slow down": a retry that
  // can't help costs one more request, a receipt never sent costs the
  // shopper their only link back to the order.
  const retry =
    response.status >= 500 ||
    (response.status === 429 && name === null) ||
    (name !== null && RETRY_NAMES.has(name));
  return { status: retry ? "retry" : "failed", code };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

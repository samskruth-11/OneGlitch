// Sending the email outbox (migration email_outbox): one claimed email, or a
// sweep of everything due. No imports beyond our own pure modules, so it
// runs under Deno (the webhook and the email-outbox function pass the real
// database calls and Resend) and under Vitest.
//
// deliver(), for one claimed email, in order:
//   1. Build the message from its payload (receiptEmail or refundEmail), From
//      "<shop name>" <RECEIPT_FROM_EMAIL>, Idempotency-Key
//      '<kind>/<outbox id>/<SHA-256 of the request>' (the same for the same
//      request, so Resend never delivers it twice within 24 h; a new one if
//      the From address or the template changed between tries).
//      The payload is the snapshot taken when the email was queued
//      (migration email_snapshot), so every try sends the same body.
//      A payload that can't be built → finish 'retry' ('no_payload').
//   2. Send. Sent → finish 'sent' with Resend's id. A quota error (Resend's
//      daily_quota_exceeded, monthly_quota_exceeded) → finish 'quota': the
//      database gives the attempt back and blocks every claim: until 00:05
//      UTC for the daily quota, a day at a time for the monthly one
//      (migrations email_quota_block, monthly_quota_probe). Resend's 409
//      invalid_idempotent_request (the key was used with another body,
//      which the key's hash should make impossible) → finish 'conflict':
//      failed for good, logged with that reason, for a person. Any
//      other failure → finish 'retry' with the error's name: the database
//      backs off and gives up after the 8th attempt, so even an error Resend
//      calls final (a bad key, an unverified domain) gets a few more tries
//      in case someone fixes it.
//   3. A finish that throws goes up: the row stays claimed until its lease
//      runs out, and the next claim tries again (same Idempotency-Key).
// sweep(): claims a batch at a time and delivers them one by one. A quota
// error stops the sweep: the rest of the batch is released (the attempt not
// counted) instead of being sent into the same wall, and no run makes a
// request again until the reset.
// Logs: the kind and the outcome code only, never an address or a body.
import { type Receipt, receiptEmail } from "./receipt-email.ts";
import { type Refund, refundEmail } from "./refund-email.ts";
import type { EmailMessage, SendOutcome } from "./resend.ts";

export const EMAIL_KINDS = ["receipt", "refund"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

/**
 * A row claim_emails returned. `payload` is the row's snapshot of
 * email_payload's JSON, taken when it was queued.
 */
export type ClaimedEmail = {
  id: string;
  kind: EmailKind;
  claimId: string;
  attempts: number;
  payload: unknown;
};

export type FinishOutcome = "sent" | "retry" | "quota" | "conflict" | "release";

export type OutboxDeps = {
  /** claim_emails; `only` narrows it to one Razorpay order's email. */
  claim: (
    max: number,
    only?: { razorpayOrderId: string; kind: EmailKind },
  ) => Promise<ClaimedEmail[]>;
  /** finish_email. */
  finish: (
    email: ClaimedEmail,
    outcome: FinishOutcome,
    code?: string,
    sentId?: string,
  ) => Promise<void>;
  send: (message: EmailMessage) => Promise<SendOutcome>;
  /** RECEIPT_FROM_EMAIL: an address on the domain verified in Resend. */
  fromAddress: string;
  log?: (line: string) => void;
};

const QUOTA_CODES = new Set(["daily_quota_exceeded", "monthly_quota_exceeded"]);

// Resend's 409: this key was used in the last 24 hours with another body.
// Retrying the same request can never succeed.
const CONFLICT_CODE = "invalid_idempotent_request";

export type DeliverResult = "sent" | "retry" | "quota" | "conflict";

export async function deliver(
  email: ClaimedEmail,
  { finish, send, fromAddress, log = console.log }: OutboxDeps,
): Promise<DeliverResult> {
  const message = await buildMessage(email, fromAddress);
  if (!message) {
    log(`email-outbox: ${email.kind} not sent (no_payload)`);
    await finish(email, "retry", "no_payload");
    return "retry";
  }
  const outcome = await send(message);
  if (outcome.status === "sent") {
    await finish(email, "sent", undefined, outcome.id);
    log(`email-outbox: ${email.kind} sent`);
    return "sent";
  }
  if (outcome.code === CONFLICT_CODE) {
    log(`email-outbox: ${email.kind} refused for good (${outcome.code})`);
    await finish(email, "conflict", outcome.code);
    return "conflict";
  }
  const result = QUOTA_CODES.has(outcome.code) ? "quota" : "retry";
  log(`email-outbox: ${email.kind} not sent (${outcome.code})`);
  await finish(email, result, outcome.code);
  return result;
}

export type SweepCounts = {
  sent: number;
  retry: number;
  quota: number;
  conflict: number;
  released: number;
};

/**
 * Up to `batches` × `batchSize` due emails, stopping at a quota error. No
 * new batch is claimed after `budgetMs`: with Resend's 10-second timeout a
 * batch of 5 takes at most 50 s, so a run stays well under an Edge
 * Function's 150-second limit.
 */
export async function sweep(
  deps: OutboxDeps,
  { batches = 6, batchSize = 5, budgetMs = 60_000, now = Date.now } = {},
): Promise<SweepCounts> {
  const counts: SweepCounts = {
    sent: 0,
    retry: 0,
    quota: 0,
    conflict: 0,
    released: 0,
  };
  const stopAt = now() + budgetMs;
  for (let batch = 0; batch < batches && now() < stopAt; batch++) {
    const claimed = await deps.claim(batchSize);
    for (const [index, email] of claimed.entries()) {
      const result = await deliver(email, deps);
      counts[result]++;
      if (result === "quota") {
        for (const rest of claimed.slice(index + 1)) {
          await deps.finish(rest, "release");
          counts.released++;
        }
        return counts;
      }
    }
    if (claimed.length < batchSize) break;
  }
  return counts;
}

/** The message for a claimed email, or null if its payload can't make one. */
export async function buildMessage(
  email: ClaimedEmail,
  fromAddress: string,
): Promise<EmailMessage | null> {
  const payload = email.payload;
  if (!isObject(payload) || typeof payload.to !== "string") return null;
  if (typeof payload.orderId !== "string") return null;
  // Our own SQL function's JSON (email_payload, its checks pin the shape).
  // A shape it doesn't have makes the builder throw: no message.
  let built: ReturnType<typeof buildByKind>;
  try {
    built = buildByKind(email.kind, payload);
  } catch {
    return null;
  }
  if (!built) return null;
  const request = {
    from: sender(built.shopName, fromAddress),
    to: payload.to,
    subject: built.subject,
    html: built.html,
    text: built.text,
  };
  return { ...request, idempotencyKey: await requestKey(email, request) };
}

/**
 * '<kind>/<outbox id>/<SHA-256 of the exact request>'. The same request
 * (a retry after a lost answer) reuses its key, so Resend never delivers it
 * twice within 24 hours. A changed request (a fixed From address, a new
 * template deployed between tries) gets a new key instead of Resend's 409,
 * so a 409 only ever means one key with two bodies: a real bug.
 */
async function requestKey(
  email: ClaimedEmail,
  r: Omit<EmailMessage, "idempotencyKey">,
): Promise<string> {
  const bytes = new TextEncoder().encode(
    JSON.stringify([r.from, r.to, r.subject, r.html, r.text]),
  );
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${email.kind}/${email.id}/${hex}`;
}

function buildByKind(kind: EmailKind, payload: Record<string, unknown>) {
  if (kind === "receipt") {
    const receipt = payload as unknown as Receipt;
    return { shopName: receipt.shop.name, ...receiptEmail(receipt) };
  }
  if (kind === "refund") {
    const refund = payload as unknown as Refund;
    return { shopName: refund.shop.name, ...refundEmail(refund) };
  }
  return null;
}

/**
 * The From header: the shop's name in quotes, then the address. Quotes,
 * backslashes, angle brackets and line breaks are dropped from the name, so
 * a shop name can't end the quotes or add a header.
 */
export function sender(name: string, address: string): string {
  const safe = name
    .replace(/["\\<>]/g, "")
    .replace(/[\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `"${safe}" <${address}>`;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Emailing a paid order's receipt, at most once. Called by the webhook after
// a payment.captured event (handler.ts); index.ts passes the real database
// calls and Resend. In order:
//   1. findReceipt (database receipt_for): the receipt, or null when there's
//      nothing to send (not paid, no email, already sent) → "none".
//   2. Build the email (receiptEmail) and send it with the Idempotency-Key
//      receipt/<order id>, from "<shop name>" <RECEIPT_FROM_EMAIL>.
//   3. Sent → markSent (database mark_receipt_sent) → "sent". If the mark
//      throws, the error goes up: the webhook answers 500, Razorpay retries,
//      and Resend answers the retry from its key without a second email.
//   4. Resend says retry (rate limit, its own error, network) → "retry": the
//      webhook answers 500. Failed (a bad request, the domain, the key, the
//      quota) → "failed": logged, and the payment still answers 200, because
//      Razorpay's retries can't fix it.
// Logs carry the outcome code only, never the address or the email.
import { type Receipt, receiptEmail } from "./receipt-email.ts";
import type { EmailMessage, SendOutcome } from "./resend.ts";

export type ReceiptToSend = Receipt & { to: string };
export type ReceiptResult = "sent" | "none" | "retry" | "failed";

export type SendReceiptDeps = {
  findReceipt: (razorpayOrderId: string) => Promise<ReceiptToSend | null>;
  send: (message: EmailMessage) => Promise<SendOutcome>;
  markSent: (razorpayOrderId: string) => Promise<void>;
  /** RECEIPT_FROM_EMAIL: an address on the domain verified in Resend. */
  fromAddress: string | undefined;
  log?: (line: string) => void;
};

export async function sendReceipt(
  razorpayOrderId: string,
  {
    findReceipt,
    send,
    markSent,
    fromAddress,
    log = console.log,
  }: SendReceiptDeps,
): Promise<ReceiptResult> {
  if (!fromAddress) {
    log("razorpay-webhook: receipt not sent (RECEIPT_FROM_EMAIL is not set)");
    return "retry";
  }
  const receipt = await findReceipt(razorpayOrderId);
  if (!receipt) return "none";

  const { subject, html, text } = receiptEmail(receipt);
  const outcome = await send({
    from: sender(receipt.shop.name, fromAddress),
    to: receipt.to,
    subject,
    html,
    text,
    idempotencyKey: `receipt/${receipt.orderId}`,
  });
  if (outcome.status !== "sent") {
    log(`razorpay-webhook: receipt not sent (${outcome.code})`);
    return outcome.status;
  }
  await markSent(razorpayOrderId);
  log("razorpay-webhook: receipt sent");
  return "sent";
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

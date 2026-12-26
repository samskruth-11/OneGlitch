// The refund email, sent when a shop cancels an order that was paid, or
// when a payment lands on a checkout that was already replaced (`reason`):
// subject, HTML and plain text. Built from the shared email parts
// (email-parts.ts), so it matches the receipt. Pure and runtime-agnostic:
// the outbox (Deno) sends it, Vitest tests it, Storybook previews it.
//
// The refund wording follows Razorpay's refund docs (read 24 Dec 2026):
// refunds go back to the method the shopper paid with, and "Amount is
// refunded within 5-7 working days" (normal speed), with the time varying
// by bank and payment method. So the email says "usually" and "can take
// longer", never a promise of an exact day.
import { formatPaise } from "../money.ts";
import { orderReference } from "../order-reference.ts";
import { site } from "../site.ts";
import {
  amountRow,
  buttonRow,
  detail,
  type EmailLine,
  emailDocument,
  esc,
  headingRow,
  istDateTime,
  LABEL,
  linesRow,
  PARAGRAPH,
  sentByLine,
  sentByRow,
  shownLine,
} from "./email-parts.ts";

export type Refund = {
  shop: { name: string; city: string };
  orderId: string;
  /** The order's status page (it shows Cancelled). Missing → no link. */
  orderPath?: string;
  /** When the shop cancelled and the refund was issued (ISO 8601). */
  refundedAt: string;
  /** The payment being refunded. */
  razorpayPaymentId: string;
  customer: { name: string };
  /** What was ordered, at the prices paid. */
  lines: EmailLine[];
  /** The amount refunded: the whole payment. */
  refundedPaise: number;
  /**
   * Why it was refunded: the shop cancelled the order, or the payment came
   * through on a checkout the shopper had already replaced with a newer
   * one (migration paid_after_close). Emails queued before it have none:
   * those were all cancels.
   */
  reason?: "cancelled" | "replaced";
};

export function refundEmail(refund: Refund) {
  const { shop, customer, lines } = refund;
  const amount = formatPaise(refund.refundedPaise);
  const refundedAt = istDateTime(refund.refundedAt);
  const reference = orderReference(refund.orderId);
  const intro =
    refund.reason === "replaced"
      ? `${customer.name}, a payment of ${amount} reached ${shop.name} for an earlier checkout that had already been replaced by a newer one. It wasn’t needed, so it has been refunded to the account or card you paid with. Your newer checkout isn’t affected.`
      : `${customer.name}, ${shop.name} cancelled your order and refunded ${amount} to the account or card you paid with.`;
  const when =
    "Refunds usually reach your account within 5–7 working days. It can take longer, depending on your bank and how you paid.";
  const help = `If it hasn’t arrived by then, write to ${site.supportEmail} with your order reference.`;
  const sentBy = sentByLine(shop);
  const orderUrl = refund.orderPath && `${site.url}${refund.orderPath}`;

  const subject = `Refund from ${shop.name}: ${amount} refunded`;

  const next = `<tr><td style="padding:28px 28px 0;">
<p style="${LABEL}">When you’ll see it</p>
<p style="${PARAGRAPH}margin-top:4px;">${esc(when)}</p>
<p style="${PARAGRAPH}margin-top:12px;">${esc(help)}</p>
</td></tr>`;

  const html = emailDocument({
    subject,
    preview: `${shop.name} refunded ${amount}. Order ${reference}.`,
    rows: [
      headingRow(shop, "Refund issued", intro),
      amountRow("Refunded", amount, refundedAt),
      `<tr><td style="padding:20px 28px 0;">
${detail("Order", reference)}${detail("Payment", refund.razorpayPaymentId)}
</td></tr>`,
      linesRow(lines, "Total refunded", amount),
      next + (orderUrl ? buttonRow(orderUrl, "See your order") : ""),
      sentByRow(sentBy),
    ].join("\n"),
  });

  const text = [
    `Refund from ${shop.name}`,
    "",
    intro,
    "",
    `Refunded: ${amount}`,
    refundedAt,
    `Order: ${reference}`,
    `Payment: ${refund.razorpayPaymentId}`,
    "",
    "Your order",
    ...lines.map(shownLine).map((l) => `- ${l.name}: ${l.each} = ${l.total}`),
    `Total refunded: ${amount}`,
    "",
    "When you’ll see it",
    when,
    help,
    "",
    ...(orderUrl ? [`See your order: ${orderUrl}`, ""] : []),
    sentBy,
    "",
  ].join("\n");

  return { subject, html, text };
}

// The payment receipt email: subject, HTML and plain text, from a paid
// order's details. Built from the shared email parts (email-parts.ts: the
// hand-written table HTML, inline styles, hex colours, escaping, IST times).
// Pure and runtime-agnostic: the outbox (Deno) sends it, Vitest tests it,
// Storybook previews it.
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
  EMAIL_COLOURS as c,
  sentByLine,
  sentByRow,
  shownLine,
} from "./email-parts.ts";

export type Receipt = {
  shop: { name: string; city: string };
  orderId: string;
  /**
   * The order's live status page, '/store/<shop>/order/<token>'. Missing →
   * the email has no "Track your order" link.
   */
  orderPath?: string;
  /** When the payment was confirmed (ISO 8601). */
  paidAt: string;
  razorpayPaymentId: string;
  customer: { name: string; address: string };
  /** Each line at the price it was ordered at (order_items). */
  lines: EmailLine[];
  /** The order's total, as charged. */
  totalPaise: number;
};

export function receiptEmail(receipt: Receipt) {
  const { shop, customer, lines } = receipt;
  const total = formatPaise(receipt.totalPaise);
  const paidAt = istDateTime(receipt.paidAt);
  const reference = orderReference(receipt.orderId);
  const thanks = `Thank you, ${customer.name}. ${shop.name} has your order.`;
  const next = `${shop.name} packs your order and brings it to you. If they have a question, they’ll call you on the mobile number you gave.`;
  const sentBy = sentByLine(shop);
  const trackUrl = receipt.orderPath && `${site.url}${receipt.orderPath}`;

  const subject = `Receipt from ${shop.name}: ${total} paid`;

  const delivery = `<tr><td style="padding:28px 28px 0;">
<p style="${LABEL}">Delivering to</p>
<p style="${PARAGRAPH}margin-top:4px;color:${c.foreground};">${esc(customer.name)}</p>
<p style="${PARAGRAPH}">${esc(customer.address).replaceAll("\n", "<br>")}</p>
<p style="${LABEL}margin-top:20px;">What happens next</p>
<p style="${PARAGRAPH}margin-top:4px;">${esc(next)}</p>
</td></tr>`;

  const html = emailDocument({
    subject,
    preview: `${total} paid to ${shop.name}. Order ${reference}.`,
    rows: [
      headingRow(shop, "Payment received", thanks),
      amountRow("Paid", total, paidAt),
      `<tr><td style="padding:20px 28px 0;">
${detail("Order", reference)}${detail("Payment", receipt.razorpayPaymentId)}
</td></tr>`,
      linesRow(lines, "Total paid", total),
      delivery + (trackUrl ? buttonRow(trackUrl, "Track your order") : ""),
      sentByRow(sentBy),
    ].join("\n"),
  });

  const text = [
    `Receipt from ${shop.name}`,
    "",
    thanks,
    "",
    `Paid: ${total}`,
    paidAt,
    `Order: ${reference}`,
    `Payment: ${receipt.razorpayPaymentId}`,
    "",
    "Your order",
    ...lines.map(shownLine).map((l) => `- ${l.name}: ${l.each} = ${l.total}`),
    `Total paid: ${total}`,
    "",
    "Delivering to",
    customer.name,
    customer.address,
    "",
    "What happens next",
    next,
    "",
    ...(trackUrl ? [`Track your order: ${trackUrl}`, ""] : []),
    sentBy,
    "",
  ].join("\n");

  return { subject, html, text };
}

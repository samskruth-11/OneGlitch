// The payment receipt email: subject, HTML and plain text, from a paid
// order's details. Hand-written HTML (chosen 11 Dec 2026), so
// it follows what email apps actually support: tables for layout, inline
// styles, hex colours (no CSS variables), web fonts with safe fallbacks
// (Gmail ignores them; Apple Mail uses them). Pure and runtime-agnostic:
// the webhook (Deno) sends it, Vitest tests it, Storybook previews it.
//
// Everything a person typed (names, the address) is escaped, so an order
// can't put HTML into someone's inbox. Times are shown in IST.
import { formatPaise } from "../_shared/money.ts";
import { orderReference } from "../_shared/order-reference.ts";
import { site } from "../_shared/site.ts";

export type Receipt = {
  shop: { name: string; city: string };
  orderId: string;
  /**
   * The order's live status page, '/store/<shop>/order/<token>' (receipt_for
   * since 12 Dec 2026). Missing → the email has no "Track your order" link.
   */
  orderPath?: string;
  /** When the payment was confirmed (ISO 8601). */
  paidAt: string;
  razorpayPaymentId: string;
  customer: { name: string; address: string };
  /** Each line at the price it was ordered at (order_items). */
  lines: { name: string; quantity: number; unitPricePaise: number }[];
  /** The order's total, as charged. */
  totalPaise: number;
};

/** The light theme's tokens as hex (a test keeps them equal to tokens.css). */
export const EMAIL_COLOURS = {
  background: "#f6f1e9",
  card: "#fffdf9",
  foreground: "#1c1712",
  body: "#4f463d",
  "muted-foreground": "#6b6157",
  border: "#e3dacd",
  "brand-soft": "#f1e2d6",
  "brand-soft-foreground": "#6e2f14",
} as const;

const c = EMAIL_COLOURS;
const SERIF = "'Instrument Serif', Georgia, 'Times New Roman', serif";
const SANS =
  "Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const PARAGRAPH = `margin:0;font-family:${SANS};font-size:16px;line-height:1.5;color:${c.body};`;
const LABEL = `margin:0;font-family:${SANS};font-size:13px;line-height:1.4;color:${c["muted-foreground"]};`;

const istTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: site.timeZone,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function receiptEmail(receipt: Receipt) {
  const { shop, customer, lines } = receipt;
  const total = formatPaise(receipt.totalPaise);
  const paidAt = `${istTime.format(new Date(receipt.paidAt))} IST`;
  const reference = orderReference(receipt.orderId);
  const line = (l: Receipt["lines"][number]) => ({
    name: l.name,
    each: `${l.quantity} × ${formatPaise(l.unitPricePaise)}`,
    total: formatPaise(l.quantity * l.unitPricePaise),
  });
  const thanks = `Thank you, ${customer.name}. ${shop.name} has your order.`;
  const next = `${shop.name} packs your order and brings it to you. If they have a question, they’ll call you on the mobile number you gave.`;
  const sentBy = `Sent by ${site.name} for ${shop.name}, ${shop.city}.`;
  const trackUrl = receipt.orderPath && `${site.url}${receipt.orderPath}`;

  const subject = `Receipt from ${shop.name}: ${total} paid`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Geist:wght@400;500&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:${c.background};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(`${total} paid to ${shop.name}. Order ${reference}.`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c.background};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:${c.card};border:1px solid ${c.border};border-radius:18px;">
<tr><td style="padding:32px 28px 0;">
<p style="${LABEL}">${esc(shop.name)} · ${esc(shop.city)}</p>
<h1 style="margin:6px 0 0;font-family:${SERIF};font-size:34px;line-height:1.1;font-weight:400;color:${c.foreground};">Payment received</h1>
<p style="${PARAGRAPH}margin-top:12px;">${esc(thanks)}</p>
</td></tr>
<tr><td style="padding:24px 28px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c["brand-soft"]};border-radius:12px;">
<tr><td style="padding:16px 20px;">
<p style="${LABEL}color:${c["brand-soft-foreground"]};">Paid</p>
<p style="margin:2px 0 0;font-family:${SERIF};font-size:32px;line-height:1.1;color:${c["brand-soft-foreground"]};">${total}</p>
<p style="${LABEL}margin-top:6px;color:${c["brand-soft-foreground"]};">${esc(paidAt)}</p>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:20px 28px 0;">
${detail("Order", reference)}${detail("Payment", receipt.razorpayPaymentId)}
</td></tr>
<tr><td style="padding:24px 28px 0;">
<h2 style="margin:0 0 4px;font-family:${SANS};font-size:16px;font-weight:500;color:${c.foreground};">Your order</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${lines
  .map(line)
  .map(
    (l) => `<tr>
<td style="padding:10px 0;border-top:1px solid ${c.border};font-family:${SANS};font-size:16px;line-height:1.4;color:${c.foreground};">${esc(l.name)}<br><span style="font-size:14px;color:${c["muted-foreground"]};">${l.each}</span></td>
<td align="right" valign="top" style="padding:10px 0 10px 12px;border-top:1px solid ${c.border};font-family:${SANS};font-size:16px;line-height:1.4;color:${c.foreground};white-space:nowrap;">${l.total}</td>
</tr>`,
  )
  .join("\n")}
<tr>
<td style="padding:12px 0 0;border-top:1px solid ${c.foreground};font-family:${SANS};font-size:16px;font-weight:500;color:${c.foreground};">Total paid</td>
<td align="right" style="padding:12px 0 0 12px;border-top:1px solid ${c.foreground};font-family:${SERIF};font-size:24px;color:${c.foreground};white-space:nowrap;">${total}</td>
</tr>
</table>
</td></tr>
<tr><td style="padding:28px 28px 0;">
<p style="${LABEL}">Delivering to</p>
<p style="${PARAGRAPH}margin-top:4px;color:${c.foreground};">${esc(customer.name)}</p>
<p style="${PARAGRAPH}">${esc(customer.address).replaceAll("\n", "<br>")}</p>
<p style="${LABEL}margin-top:20px;">What happens next</p>
<p style="${PARAGRAPH}margin-top:4px;">${esc(next)}</p>
</td></tr>${trackUrl ? trackButton(trackUrl) : ""}
<tr><td style="padding:28px;">
<p style="${LABEL}border-top:1px solid ${c.border};padding-top:20px;">${esc(sentBy)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;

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
    ...lines.map(line).map((l) => `- ${l.name}: ${l.each} = ${l.total}`),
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

/**
 * "Track your order": a link drawn as the app's primary button (ink fill,
 * paper text, fully rounded), in a table cell so Outlook keeps the shape.
 */
function trackButton(url: string): string {
  return `
<tr><td style="padding:24px 28px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="border-radius:999px;background:${c.foreground};">
<a href="${esc(url)}" style="display:block;padding:14px 24px;font-family:${SANS};font-size:16px;font-weight:500;line-height:1.2;color:${c.background};text-decoration:none;border-radius:999px;">Track your order</a>
</td></tr>
</table>
</td></tr>`;
}

/** A small label above its value (order reference, payment id). */
function detail(label: string, value: string): string {
  return `<p style="${LABEL}margin-top:8px;">${label}: <span style="color:${c.foreground};">${esc(value)}</span></p>`;
}

/** Makes typed text safe inside HTML: & < > " ' become entities. */
function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

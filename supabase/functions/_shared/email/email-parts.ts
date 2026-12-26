// The pieces every email to a shopper is made of (the receipt, the refund
// note), so they look like one family and follow the same rules. Hand-written
// HTML (chosen 11 Dec 2026), so it follows what email apps actually support:
// tables for layout, inline styles, hex colours (no CSS variables), web fonts
// with safe fallbacks (Gmail ignores them; Apple Mail uses them). Pure and
// runtime-agnostic: Deno sends the emails, Vitest tests them, Storybook
// previews them.
//
// Everything a person typed goes through esc(), so an order can't put HTML
// into someone's inbox. Times are shown in IST.
import { formatPaise } from "../money.ts";
import { site } from "../site.ts";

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
export const SERIF = "'Instrument Serif', Georgia, 'Times New Roman', serif";
export const SANS =
  "Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
export const PARAGRAPH = `margin:0;font-family:${SANS};font-size:16px;line-height:1.5;color:${c.body};`;
export const LABEL = `margin:0;font-family:${SANS};font-size:13px;line-height:1.4;color:${c["muted-foreground"]};`;

const istTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: site.timeZone,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "11 Dec 2026, 12:07 pm IST" from an ISO 8601 time. */
export function istDateTime(iso: string): string {
  return `${istTime.format(new Date(iso))} IST`;
}

export type EmailLine = {
  name: string;
  quantity: number;
  unitPricePaise: number;
};

/** A line as shown: its name, "2 × ₹40" and its total. */
export function shownLine(l: EmailLine) {
  return {
    name: l.name,
    each: `${l.quantity} × ${formatPaise(l.unitPricePaise)}`,
    total: formatPaise(l.quantity * l.unitPricePaise),
  };
}

/**
 * The page around an email's rows: the head, the hidden preview line, the
 * background and the card. `rows` are <tr>s of the card's table.
 */
export function emailDocument({
  subject,
  preview,
  rows,
}: {
  subject: string;
  preview: string;
  rows: string;
}): string {
  return `<!doctype html>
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
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c.background};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:${c.card};border:1px solid ${c.border};border-radius:18px;">
${rows}
</table>
</td></tr>
</table>
</body>
</html>
`;
}

/** The shop's name and city, the big serif heading, and the first paragraph. */
export function headingRow(
  shop: { name: string; city: string },
  heading: string,
  intro: string,
): string {
  return `<tr><td style="padding:32px 28px 0;">
<p style="${LABEL}">${esc(shop.name)} · ${esc(shop.city)}</p>
<h1 style="margin:6px 0 0;font-family:${SERIF};font-size:34px;line-height:1.1;font-weight:400;color:${c.foreground};">${esc(heading)}</h1>
<p style="${PARAGRAPH}margin-top:12px;">${esc(intro)}</p>
</td></tr>`;
}

/** The amount in the brand-soft box: its label, the amount, the time. */
export function amountRow(label: string, amount: string, when: string): string {
  return `<tr><td style="padding:24px 28px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c["brand-soft"]};border-radius:12px;">
<tr><td style="padding:16px 20px;">
<p style="${LABEL}color:${c["brand-soft-foreground"]};">${esc(label)}</p>
<p style="margin:2px 0 0;font-family:${SERIF};font-size:32px;line-height:1.1;color:${c["brand-soft-foreground"]};">${esc(amount)}</p>
<p style="${LABEL}margin-top:6px;color:${c["brand-soft-foreground"]};">${esc(when)}</p>
</td></tr>
</table>
</td></tr>`;
}

/** The order's lines, then a total row with its label. */
export function linesRow(
  lines: EmailLine[],
  totalLabel: string,
  total: string,
): string {
  return `<tr><td style="padding:24px 28px 0;">
<h2 style="margin:0 0 4px;font-family:${SANS};font-size:16px;font-weight:500;color:${c.foreground};">Your order</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${lines
  .map(shownLine)
  .map(
    (l) => `<tr>
<td style="padding:10px 0;border-top:1px solid ${c.border};font-family:${SANS};font-size:16px;line-height:1.4;color:${c.foreground};">${esc(l.name)}<br><span style="font-size:14px;color:${c["muted-foreground"]};">${l.each}</span></td>
<td align="right" valign="top" style="padding:10px 0 10px 12px;border-top:1px solid ${c.border};font-family:${SANS};font-size:16px;line-height:1.4;color:${c.foreground};white-space:nowrap;">${l.total}</td>
</tr>`,
  )
  .join("\n")}
<tr>
<td style="padding:12px 0 0;border-top:1px solid ${c.foreground};font-family:${SANS};font-size:16px;font-weight:500;color:${c.foreground};">${esc(totalLabel)}</td>
<td align="right" style="padding:12px 0 0 12px;border-top:1px solid ${c.foreground};font-family:${SERIF};font-size:24px;color:${c.foreground};white-space:nowrap;">${total}</td>
</tr>
</table>
</td></tr>`;
}

/**
 * A link drawn as the app's primary button (ink fill, paper text, fully
 * rounded), in a table cell so Outlook keeps the shape.
 */
export function buttonRow(url: string, label: string): string {
  return `
<tr><td style="padding:24px 28px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="border-radius:999px;background:${c.foreground};">
<a href="${esc(url)}" style="display:block;padding:14px 24px;font-family:${SANS};font-size:16px;font-weight:500;line-height:1.2;color:${c.background};text-decoration:none;border-radius:999px;">${esc(label)}</a>
</td></tr>
</table>
</td></tr>`;
}

/** "Sent by OneGlitch for <shop>, <city>." under a rule. */
export function sentByRow(sentBy: string): string {
  return `<tr><td style="padding:28px;">
<p style="${LABEL}border-top:1px solid ${c.border};padding-top:20px;">${esc(sentBy)}</p>
</td></tr>`;
}

export function sentByLine(shop: { name: string; city: string }): string {
  return `Sent by ${site.name} for ${shop.name}, ${shop.city}.`;
}

/** A small label above its value (order reference, payment id). */
export function detail(label: string, value: string): string {
  return `<p style="${LABEL}margin-top:8px;">${label}: <span style="color:${c.foreground};">${esc(value)}</span></p>`;
}

/** Makes typed text safe inside HTML: & < > " ' become entities. */
export function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

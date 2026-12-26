import { describe, expect, it } from "vitest";
import { type Refund, refundEmail } from "./refund-email";

// Made-up values for tests only.
const refund: Refund = {
  shop: { name: "Kesari Oven", city: "Hubballi" },
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  refundedAt: "2026-12-24T06:37:54Z",
  razorpayPaymentId: "pay_Fake123",
  customer: { name: "Asha Rao" },
  lines: [
    { name: "Ladi pav (6 pcs)", quantity: 2, unitPricePaise: 4000 },
    { name: "Milk bread, 400 g", quantity: 1, unitPricePaise: 4550 },
  ],
  refundedPaise: 12550,
};

describe("refundEmail", () => {
  it("says who refunded what in the subject", () => {
    expect(refundEmail(refund).subject).toBe(
      "Refund from Kesari Oven: ₹125.50 refunded",
    );
  });

  it("says the shop cancelled the order and refunded the amount", () => {
    const { html, text } = refundEmail(refund);
    expect(html).toContain(">Refund issued</h1>");
    for (const body of [html, text]) {
      expect(body).toContain(
        "Asha Rao, Kesari Oven cancelled your order and refunded ₹125.50",
      );
    }
  });

  it("says a replaced checkout's payment wasn't needed, not that the shop cancelled", () => {
    const { html, text } = refundEmail({ ...refund, reason: "replaced" });
    for (const body of [html, text]) {
      expect(body).toContain(
        "Asha Rao, a payment of ₹125.50 reached Kesari Oven for an earlier checkout that had already been replaced by a newer one.",
      );
      expect(body).toContain("It wasn’t needed, so it has been refunded");
      expect(body).toContain("Your newer checkout isn’t affected.");
      expect(body).not.toContain("cancelled your order");
    }
  });

  it("reads an email queued with no reason as a cancel", () => {
    const { text } = refundEmail({ ...refund, reason: undefined });
    expect(text).toContain("Kesari Oven cancelled your order");
    expect(refundEmail({ ...refund, reason: "cancelled" }).text).toBe(text);
  });

  it("puts the amount in the box labelled Refunded, with the time in IST", () => {
    const { html, text } = refundEmail(refund);
    expect(html).toMatch(/>Refunded<\/p>\s*<p[^>]*>₹125.50<\/p>/);
    expect(text).toContain("Refunded: ₹125.50");
    for (const body of [html, text]) {
      // 06:37 UTC is 12:07 in India.
      expect(body).toMatch(/24 Dec 2026, 12:07\s?pm IST/);
    }
  });

  it("gives the order reference, the payment id and every line", () => {
    const { html, text } = refundEmail(refund);
    for (const body of [html, text]) {
      expect(body).toContain("0B7C2F4E");
      expect(body).toContain("pay_Fake123");
      expect(body).toContain("Ladi pav (6 pcs)");
      expect(body).toContain("2 × ₹40");
      expect(body).toContain("1 × ₹45.50");
      expect(body).toContain("Total refunded");
    }
  });

  it("says when banks usually show it, without promising a day", () => {
    const { html, text } = refundEmail(refund);
    for (const body of [html, text]) {
      expect(body).toContain(
        "usually reach your account within 5–7 working days",
      );
      expect(body).toContain("It can take longer");
      expect(body).toContain("support@oneglitch.tech");
    }
  });

  it("links to the order's page when there is one", () => {
    const path = "/store/kesari-oven/order/0123456789abcdef0123456789abcdef";
    const { html, text } = refundEmail({ ...refund, orderPath: path });
    expect(html).toContain(`href="https://thela-wine.vercel.app${path}"`);
    expect(html).toContain(">See your order</a>");
    expect(text).toContain(
      `See your order: https://thela-wine.vercel.app${path}`,
    );
    expect(refundEmail(refund).html).not.toContain("See your order");
  });

  it("says which app sent it, and never calls anything a demo or a test", () => {
    const { html, text } = refundEmail(refund);
    for (const body of [html, text]) {
      expect(body).toContain("Sent by OneGlitch for Kesari Oven, Hubballi.");
      expect(body).not.toMatch(/demo|made up|test mode|fictional/i);
    }
  });

  it("escapes everything people typed, so it can't add HTML", () => {
    const { html } = refundEmail({
      ...refund,
      shop: { name: "Rao & Sons <b>", city: "Hubli" },
      customer: { name: '<img src=x onerror="alert(1)">' },
      lines: [{ name: "<script>x</script>", quantity: 1, unitPricePaise: 100 }],
      refundedPaise: 100,
    });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("Rao &amp; Sons &lt;b&gt;");
  });

  it("keeps the text version free of HTML", () => {
    expect(refundEmail(refund).text).not.toMatch(/<[a-z]/i);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveToken, themeVariables } from "@/styles/token-catalogue";
import { EMAIL_COLOURS, type Receipt, receiptEmail } from "./receipt-email";

// Made-up values for tests only.
const receipt: Receipt = {
  shop: { name: "Kesari Oven", city: "Hubballi" },
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  paidAt: "2026-12-11T06:37:54Z",
  razorpayPaymentId: "pay_Fake123",
  customer: {
    name: "Asha Rao",
    address: "12, 2nd Cross\nVidyanagar, Hubballi",
  },
  lines: [
    { name: "Ladi pav (6 pcs)", quantity: 2, unitPricePaise: 4000 },
    { name: "Milk bread, 400 g", quantity: 1, unitPricePaise: 4550 },
  ],
  totalPaise: 12550,
};

describe("receiptEmail", () => {
  it("links to the order's live page in both versions", () => {
    const path = "/store/kesari-oven/order/0123456789abcdef0123456789abcdef";
    const { html, text } = receiptEmail({ ...receipt, orderPath: path });
    expect(html).toContain(`href="https://thela-wine.vercel.app${path}"`);
    expect(html).toContain(">Track your order</a>");
    expect(text).toContain(
      `Track your order: https://thela-wine.vercel.app${path}`,
    );
  });

  it("has no tracking link when the receipt has no order path", () => {
    const { html, text } = receiptEmail(receipt);
    expect(html).not.toContain("Track your order");
    expect(text).not.toContain("Track your order");
  });

  it("says who it's from and what was paid in the subject", () => {
    expect(receiptEmail(receipt).subject).toBe(
      "Receipt from Kesari Oven: ₹125.50 paid",
    );
  });

  it("lists each line with its quantity, price each and line total", () => {
    const { html, text } = receiptEmail(receipt);
    for (const body of [html, text]) {
      expect(body).toContain("Ladi pav (6 pcs)");
      expect(body).toContain("2 × ₹40");
      expect(body).toContain("₹80");
      expect(body).toContain("1 × ₹45.50");
      expect(body).toContain("₹125.50");
    }
  });

  it("gives the reference, the payment id and the time in IST", () => {
    const { html, text } = receiptEmail(receipt);
    for (const body of [html, text]) {
      expect(body).toContain("0B7C2F4E");
      expect(body).toContain("pay_Fake123");
      // 06:37 UTC is 12:07 in India.
      expect(body).toMatch(/11 Dec 2026, 12:07\s?pm IST/);
    }
  });

  it("thanks the shopper and keeps the address's line breaks", () => {
    const { html, text } = receiptEmail(receipt);
    expect(html).toContain("Thank you, Asha Rao.");
    expect(html).toContain("12, 2nd Cross<br>Vidyanagar, Hubballi");
    expect(text).toContain("12, 2nd Cross\nVidyanagar, Hubballi");
  });

  // What the checkout saves since the address has separate fields (the
  // app's formatDeliveryAddress): the receipt shows all four lines.
  it("shows an address from the four checkout fields whole, a line each", () => {
    const { html, text } = receiptEmail({
      ...receipt,
      customer: {
        name: "Asha Rao",
        address:
          "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021",
      },
    });
    expect(html).toContain(
      "12, Sai Residency<br>2nd Cross, Vidyanagar<br>Landmark: Near the bus stop<br>580021",
    );
    expect(text).toContain(
      "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021",
    );
  });

  it("says which app sent it, and never calls anything a demo", () => {
    const { html, text } = receiptEmail(receipt);
    for (const body of [html, text]) {
      expect(body).toContain("Sent by OneGlitch for Kesari Oven");
      // The rule (11 Dec 2026): no "demo", "made up" or "test mode".
      expect(body).not.toMatch(/demo|made up|test mode/i);
    }
  });

  it("escapes everything people typed, so it can't add HTML", () => {
    const { html } = receiptEmail({
      ...receipt,
      customer: {
        name: '<img src=x onerror="alert(1)">',
        address: "Flat 4 & 5 <b>top</b>",
      },
    });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("Flat 4 &amp; 5 &lt;b&gt;top&lt;/b&gt;");
  });

  it("keeps the text version free of HTML", () => {
    expect(receiptEmail(receipt).text).not.toMatch(/<[a-z]/i);
  });
});

describe("EMAIL_COLOURS", () => {
  // Email apps can't read CSS variables, so the email carries plain hex
  // values. This keeps them equal to the light theme's tokens.
  it("matches the light theme in tokens.css", () => {
    const tokens = themeVariables(
      readFileSync(join(process.cwd(), "src/styles/tokens.css"), "utf8"),
    ).light;
    for (const [name, value] of Object.entries(EMAIL_COLOURS)) {
      expect(value, name).toBe(resolveToken(tokens, name));
    }
  });
});

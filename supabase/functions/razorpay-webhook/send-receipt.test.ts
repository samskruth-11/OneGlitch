import { describe, expect, it, vi } from "vitest";
import { receiptEmail } from "./receipt-email";
import type { SendOutcome } from "./resend";
import { type ReceiptToSend, sendReceipt, sender } from "./send-receipt";

// Made-up values for tests only.
const receipt: ReceiptToSend = {
  to: "asha@example.test",
  shop: { name: "Kesari Oven", city: "Hubballi" },
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  paidAt: "2026-12-11T06:37:54Z",
  razorpayPaymentId: "pay_Fake123",
  customer: { name: "Asha Rao", address: "12, 2nd Cross, Vidyanagar" },
  lines: [{ name: "Ladi pav (6 pcs)", quantity: 2, unitPricePaise: 4000 }],
  totalPaise: 8000,
};

function deps({
  found = receipt as ReceiptToSend | null,
  outcome = { status: "sent", id: "email-id-1" } as SendOutcome,
  noSender = false,
} = {}) {
  return {
    findReceipt: vi.fn(async () => found),
    send: vi.fn(async () => outcome),
    markSent: vi.fn(async () => {}),
    fromAddress: noSender ? undefined : "receipts@example.test",
    log: vi.fn(),
  };
}

describe("sendReceipt", () => {
  it("sends the receipt once, then marks it sent", async () => {
    const d = deps();
    await expect(sendReceipt("order_Fake1", d)).resolves.toBe("sent");

    expect(d.findReceipt).toHaveBeenCalledWith("order_Fake1");
    const { subject, html, text } = receiptEmail(receipt);
    expect(d.send).toHaveBeenCalledWith({
      from: '"Kesari Oven" <receipts@example.test>',
      to: "asha@example.test",
      subject,
      html,
      text,
      idempotencyKey: `receipt/${receipt.orderId}`,
    });
    expect(d.markSent).toHaveBeenCalledWith("order_Fake1");
    // Marked only after the send.
    const [sentAt] = d.send.mock.invocationCallOrder;
    const [markedAt] = d.markSent.mock.invocationCallOrder;
    expect(markedAt).toBeGreaterThan(sentAt ?? Infinity);
  });

  it("does nothing when there's no receipt to send", async () => {
    const d = deps({ found: null });
    await expect(sendReceipt("order_Fake1", d)).resolves.toBe("none");
    expect(d.send).not.toHaveBeenCalled();
    expect(d.markSent).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: "retry", code: "rate_limit_exceeded" }, "retry"],
    [{ status: "failed", code: "validation_error" }, "failed"],
  ] as const)("doesn't mark it sent when Resend says %o", async (o, result) => {
    const d = deps({ outcome: o });
    await expect(sendReceipt("order_Fake1", d)).resolves.toBe(result);
    expect(d.markSent).not.toHaveBeenCalled();
    expect(d.log).toHaveBeenCalledWith(expect.stringContaining(o.code));
  });

  it("asks for a retry, without sending, when the sender isn't set", async () => {
    const d = deps({ noSender: true });
    await expect(sendReceipt("order_Fake1", d)).resolves.toBe("retry");
    expect(d.send).not.toHaveBeenCalled();
  });

  it("never logs the customer's address or email", async () => {
    for (const outcome of [
      { status: "sent", id: "email-id-1" },
      { status: "failed", code: "validation_error" },
    ] as const) {
      const d = deps({ outcome });
      await sendReceipt("order_Fake1", d);
      const logged = d.log.mock.calls.flat().join("\n");
      expect(logged).not.toContain(receipt.to);
      expect(logged).not.toContain(receipt.customer.address);
    }
  });
});

describe("sender", () => {
  it("puts the shop's name in quotes before the address", () => {
    expect(sender("Kesari Oven", "receipts@example.test")).toBe(
      '"Kesari Oven" <receipts@example.test>',
    );
  });

  it("drops characters that would break the header", () => {
    expect(sender('Rao "Best" <Bakes>\r\nBcc: x', "r@example.test")).toBe(
      '"Rao Best Bakes Bcc: x" <r@example.test>',
    );
  });
});

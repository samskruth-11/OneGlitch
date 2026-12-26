import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  type ClaimedEmail,
  type OutboxDeps,
  buildMessage,
  deliver,
  sender,
  sweep,
} from "./outbox";
import { type Receipt, receiptEmail } from "./receipt-email";
import type { SendOutcome } from "./resend";

// Made-up values for tests only.
const receipt: Receipt & { to: string } = {
  to: "asha@example.test",
  shop: { name: "Kesari Oven", city: "Hubballi" },
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  paidAt: "2026-12-11T06:37:54Z",
  razorpayPaymentId: "pay_Fake123",
  customer: { name: "Asha Rao", address: "12, 2nd Cross, Vidyanagar" },
  lines: [{ name: "Ladi pav (6 pcs)", quantity: 2, unitPricePaise: 4000 }],
  totalPaise: 8000,
};

const claimed = (n = 1, payload: unknown = receipt): ClaimedEmail => ({
  id: `outbox-${n}`,
  kind: "receipt",
  claimId: `claim-${n}`,
  attempts: 1,
  payload,
});

function deps({
  outcomes = [{ status: "sent", id: "email-id-1" }] as SendOutcome[],
  batches = [[claimed()]] as ClaimedEmail[][],
} = {}) {
  const sendQueue = [...outcomes];
  const claimQueue = [...batches];
  return {
    claim: vi.fn(async () => claimQueue.shift() ?? []),
    finish: vi.fn<OutboxDeps["finish"]>(async () => {}),
    send: vi.fn(
      async () => sendQueue.shift() ?? ({ status: "sent", id: "x" } as const),
    ),
    fromAddress: "receipts@example.test",
    log: vi.fn(),
  };
}

describe("deliver", () => {
  it("sends the receipt with its order's key, then finishes it as sent", async () => {
    const d = deps();
    await expect(deliver(claimed(), d)).resolves.toBe("sent");

    const { subject, html, text } = receiptEmail(receipt);
    expect(d.send).toHaveBeenCalledWith({
      from: '"Kesari Oven" <receipts@example.test>',
      to: "asha@example.test",
      subject,
      html,
      text,
      idempotencyKey: expect.stringMatching(
        /^receipt\/outbox-1\/[0-9a-f]{64}$/,
      ),
    });
    expect(d.finish).toHaveBeenCalledWith(
      claimed(),
      "sent",
      undefined,
      "email-id-1",
    );
    // Finished only after the send.
    const [sentAt] = d.send.mock.invocationCallOrder;
    const [finishedAt] = d.finish.mock.invocationCallOrder;
    expect(finishedAt).toBeGreaterThan(sentAt ?? Infinity);
  });

  it.each([
    ["a retry", { status: "retry", code: "rate_limit_exceeded" }, "retry"],
    ["a final error", { status: "failed", code: "validation_error" }, "retry"],
    [
      "the daily quota",
      { status: "failed", code: "daily_quota_exceeded" },
      "quota",
    ],
    [
      "the monthly quota",
      { status: "failed", code: "monthly_quota_exceeded" },
      "quota",
    ],
    [
      "an idempotency conflict",
      { status: "failed", code: "invalid_idempotent_request" },
      "conflict",
    ],
  ] as const)(
    "finishes %s from Resend with the right outcome and its code",
    async (_, outcome, result) => {
      const d = deps({ outcomes: [outcome] });
      await expect(deliver(claimed(), d)).resolves.toBe(result);
      expect(d.finish).toHaveBeenCalledWith(claimed(), result, outcome.code);
    },
  );

  it.each([
    ["no payload", null],
    ["a payload without an address", { ...receipt, to: undefined }],
    [
      "a payload the email can't be built from",
      { to: "a@b.test", orderId: "x" },
    ],
  ])("doesn't send %s: a retry, so the row isn't lost", async (_, payload) => {
    const d = deps();
    await expect(deliver(claimed(1, payload), d)).resolves.toBe("retry");
    expect(d.send).not.toHaveBeenCalled();
    expect(d.finish).toHaveBeenCalledWith(
      expect.anything(),
      "retry",
      "no_payload",
    );
  });

  it("logs an idempotency conflict as final, with its reason and no address", async () => {
    const d = deps({
      outcomes: [{ status: "failed", code: "invalid_idempotent_request" }],
    });
    await deliver(claimed(), d);
    expect(d.log).toHaveBeenCalledWith(
      "email-outbox: receipt refused for good (invalid_idempotent_request)",
    );
  });

  it("lets a failed finish go up (the lease runs out and it's tried again)", async () => {
    const d = deps();
    d.finish.mockRejectedValueOnce(new Error("database down"));
    await expect(deliver(claimed(), d)).rejects.toThrow("database down");
  });

  it("never logs the customer's address or email", async () => {
    for (const outcome of [
      { status: "sent", id: "email-id-1" },
      { status: "failed", code: "validation_error" },
    ] as const) {
      const d = deps({ outcomes: [outcome] });
      await deliver(claimed(), d);
      const logged = d.log.mock.calls.flat().join("\n");
      expect(logged).not.toContain(receipt.to);
      expect(logged).not.toContain(receipt.customer.address);
    }
  });
});

describe("sweep", () => {
  it("delivers every claimed email, a batch at a time, until a short batch", async () => {
    const full = [claimed(1), claimed(2)];
    const d = deps({ batches: [full, [claimed(3)]] });
    await expect(sweep(d, { batches: 5, batchSize: 2 })).resolves.toEqual({
      sent: 3,
      retry: 0,
      quota: 0,
      conflict: 0,
      released: 0,
    });
    expect(d.claim).toHaveBeenCalledTimes(2);
  });

  it("goes on after an idempotency conflict: it's that email's problem only", async () => {
    const d = deps({
      batches: [[claimed(1), claimed(2)]],
      outcomes: [
        { status: "failed", code: "invalid_idempotent_request" },
        { status: "sent", id: "email-id-2" },
      ],
    });
    await expect(sweep(d, { batchSize: 2 })).resolves.toMatchObject({
      sent: 1,
      conflict: 1,
    });
  });

  it("stops at a quota error and releases the rest of the batch unsent", async () => {
    const d = deps({
      batches: [[claimed(1), claimed(2), claimed(3)], [claimed(4)]],
      outcomes: [{ status: "failed", code: "daily_quota_exceeded" }],
    });
    await expect(sweep(d, { batchSize: 3 })).resolves.toEqual({
      sent: 0,
      retry: 0,
      quota: 1,
      conflict: 0,
      released: 2,
    });
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(d.claim).toHaveBeenCalledTimes(1);
    expect(d.finish).toHaveBeenCalledWith(claimed(2), "release");
    expect(d.finish).toHaveBeenCalledWith(claimed(3), "release");
  });

  it("claims no new batch once its time is up", async () => {
    const d = deps({ batches: [[claimed(1)], [claimed(2)]] });
    const clock = [0, 0, 70_000];
    const counts = await sweep(d, {
      batchSize: 1,
      budgetMs: 60_000,
      now: () => clock.shift() ?? 70_000,
    });
    expect(counts.sent).toBe(1);
    expect(d.claim).toHaveBeenCalledTimes(1);
  });

  it("stops after its last batch even if more are due", async () => {
    const d = deps({
      batches: [[claimed(1)], [claimed(2)], [claimed(3)]],
    });
    const counts = await sweep(d, { batches: 2, batchSize: 1 });
    expect(counts.sent).toBe(2);
    expect(d.claim).toHaveBeenCalledTimes(2);
  });
});

describe("buildMessage", () => {
  it("builds the refund email for a refund row", async () => {
    const refund = {
      to: "asha@example.test",
      shop: { name: "Kesari Oven", city: "Hubballi" },
      orderId: receipt.orderId,
      refundedAt: "2026-12-24T06:37:54Z",
      razorpayPaymentId: "pay_Fake123",
      customer: { name: "Asha Rao" },
      lines: receipt.lines,
      refundedPaise: 8000,
    };
    const message = await buildMessage(
      { ...claimed(1, refund), kind: "refund" },
      "r@example.test",
    );
    expect(message).toMatchObject({
      from: '"Kesari Oven" <r@example.test>',
      to: "asha@example.test",
      subject: "Refund from Kesari Oven: ₹80 refunded",
      idempotencyKey: expect.stringMatching(/^refund\/outbox-1\/[0-9a-f]{64}$/),
    });
  });

  it("keys the email by its outbox row and a hash of the exact request", async () => {
    const message = await buildMessage(claimed(1), "r@example.test");
    const { from, to, subject, html, text } = message!;
    const hash = createHash("sha256")
      .update(JSON.stringify([from, to, subject, html, text]))
      .digest("hex");
    expect(message?.idempotencyKey).toBe(`receipt/outbox-1/${hash}`);
  });

  it("uses the same key on every try of the same request", async () => {
    const first = await buildMessage(claimed(1), "r@example.test");
    const again = await buildMessage(
      { ...claimed(1), attempts: 5 },
      "r@example.test",
    );
    expect(again).toEqual(first);
  });

  it("uses a new key once the request changes (a fixed From address)", async () => {
    const first = await buildMessage(claimed(1), "old@example.test");
    const fixed = await buildMessage(claimed(1), "new@example.test");
    expect(fixed?.idempotencyKey).not.toBe(first?.idempotencyKey);
    expect(fixed?.idempotencyKey).toMatch(/^receipt\/outbox-1\//);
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

import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  EVENT_ID_HEADER,
  handleRazorpayWebhook,
  MAX_BODY_BYTES,
  razorpaySignature,
  SIGNATURE_HEADER,
} from "./handler";

// A made-up secret for tests only.
const secret = "test-webhook-secret-not-used-anywhere";

const captured = {
  event: "payment.captured",
  // When Razorpay made the event: 2026-12-24 06:00:00 UTC.
  created_at: 1_798_092_000,
  payload: {
    payment: {
      entity: {
        id: "pay_Fake1",
        order_id: "order_Fake1",
        amount: 8500,
        status: "captured",
        contact: "+919876500001",
      },
    },
  },
};

/** Signed with Node's own HMAC: an independent check of ours. */
const nodeSignature = (body: string, key = secret) =>
  createHmac("sha256", key).update(body, "utf8").digest("hex");

function webhook(
  body: unknown,
  {
    signature,
    eventId = "evt_Fake1",
    method = "POST",
  }: {
    signature?: string | null;
    eventId?: string | null;
    method?: string;
  } = {},
) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const headers = new Headers({ "content-type": "application/json" });
  const sig = signature === undefined ? nodeSignature(text) : signature;
  if (sig !== null) headers.set(SIGNATURE_HEADER, sig);
  if (eventId !== null) headers.set(EVENT_ID_HEADER, eventId);
  return new Request("https://example.test/functions/v1/razorpay-webhook", {
    method,
    headers,
    body: method === "POST" ? text : undefined,
  });
}

function deps(outcome: string | Error = "paid") {
  return {
    secret,
    recordEvent: vi.fn(async () => {
      if (outcome instanceof Error) throw outcome;
      return outcome;
    }),
    log: vi.fn(),
  };
}

const answer = async (response: Response) => ({
  status: response.status,
  ...((await response.json()) as { outcome: string }),
});

describe("razorpaySignature", () => {
  it("matches Node's HMAC-SHA256 of the same body", async () => {
    const body = JSON.stringify(captured);
    expect(
      await razorpaySignature(secret, new TextEncoder().encode(body)),
    ).toBe(nodeSignature(body));
  });
});

describe("handleRazorpayWebhook", () => {
  it("records a signed payment event and answers with the outcome", async () => {
    const d = deps("paid");

    expect(
      await answer(await handleRazorpayWebhook(webhook(captured), d)),
    ).toEqual({ status: 200, outcome: "paid" });
    expect(d.recordEvent).toHaveBeenCalledWith({
      eventId: "evt_Fake1",
      type: "payment.captured",
      razorpayOrderId: "order_Fake1",
      razorpayPaymentId: "pay_Fake1",
      amountPaise: 8500,
      occurredAt: "2026-12-24T06:00:00.000Z",
    });
    // The log never holds the body (the shopper's contact is in it).
    expect(JSON.stringify(d.log.mock.calls)).not.toContain("9876500001");
  });

  it.each([
    ["no signature", { signature: null }],
    [
      "a signature from another secret",
      { signature: nodeSignature(JSON.stringify(captured), "other-secret") },
    ],
    ["a malformed signature", { signature: "abc" }],
  ])("refuses %s and records nothing", async (_, options) => {
    const d = deps();
    expect(
      (await handleRazorpayWebhook(webhook(captured, options), d)).status,
    ).toBe(401);
    expect(d.recordEvent).not.toHaveBeenCalled();
  });

  it("refuses a body changed after signing", async () => {
    const d = deps();
    const signature = nodeSignature(JSON.stringify(captured));
    const changed = {
      ...captured,
      payload: {
        payment: { entity: { ...captured.payload.payment.entity, amount: 1 } },
      },
    };
    expect(
      (await handleRazorpayWebhook(webhook(changed, { signature }), d)).status,
    ).toBe(401);
    expect(d.recordEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["no event id", captured, { eventId: null }],
    ["a body that isn't JSON", "not json", {}],
    [
      "a payment event without an amount",
      {
        event: "payment.captured",
        payload: { payment: { entity: { id: "pay_X", order_id: "order_X" } } },
      },
      {},
    ],
  ])("answers 400 to %s", async (_, body, options) => {
    const d = deps();
    expect(
      (await handleRazorpayWebhook(webhook(body, options), d)).status,
    ).toBe(400);
    expect(d.recordEvent).not.toHaveBeenCalled();
  });

  it("passes other event types on with no payment details (the database ignores them)", async () => {
    const d = deps("ignored");
    await handleRazorpayWebhook(
      webhook({ event: "order.paid", payload: {} }),
      d,
    );
    expect(d.recordEvent).toHaveBeenCalledWith({
      eventId: "evt_Fake1",
      type: "order.paid",
      razorpayOrderId: null,
      razorpayPaymentId: null,
      amountPaise: null,
      occurredAt: null,
    });
  });

  it.each([
    ["missing", undefined],
    ["in milliseconds", 1_798_092_000_000],
    ["a string", "1798092000"],
    ["a fraction", 1_798_092_000.5],
  ])(
    "records a payment whose event time is %s, with no time (the database uses now())",
    async (_, createdAt) => {
      const d = deps("paid");
      const body = { ...captured, created_at: createdAt };
      expect((await handleRazorpayWebhook(webhook(body), d)).status).toBe(200);
      expect(d.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ occurredAt: null }),
      );
    },
  );

  it("answers 500 when the database fails, so Razorpay retries", async () => {
    expect(
      await answer(
        await handleRazorpayWebhook(webhook(captured), deps(new Error("down"))),
      ),
    ).toEqual({ status: 500, outcome: "not_recorded" });
  });

  it("answers 503 without a secret, and 405 to anything but POST", async () => {
    expect(
      (
        await handleRazorpayWebhook(webhook(captured), {
          ...deps(),
          secret: undefined,
        })
      ).status,
    ).toBe(503);
    expect(
      (
        await handleRazorpayWebhook(
          webhook(captured, { method: "GET" }),
          deps(),
        )
      ).status,
    ).toBe(405);
  });

  it("refuses a body over the size limit before checking anything", async () => {
    const big = JSON.stringify({ event: "x", pad: "a".repeat(MAX_BODY_BYTES) });
    const d = deps();
    expect((await handleRazorpayWebhook(webhook(big), d)).status).toBe(413);
    expect(d.recordEvent).not.toHaveBeenCalled();
  });
});

describe("handleRazorpayWebhook: the receipt", () => {
  const withReceipt = (outcome: string, failure?: Error) => ({
    ...deps(outcome),
    sendReceiptNow: vi.fn(async () => {
      if (failure) throw failure;
    }),
  });

  it("sends it straight away after a captured payment answers paid", async () => {
    const d = withReceipt("paid");
    expect(
      await answer(await handleRazorpayWebhook(webhook(captured), d)),
    ).toEqual({ status: 200, outcome: "paid" });
    expect(d.sendReceiptNow).toHaveBeenCalledWith("order_Fake1");
  });

  it.each([
    ["a redelivery (the outbox already has it)", captured, "duplicate"],
    ["a failed payment", { ...captured, event: "payment.failed" }, "failed"],
    ["an amount mismatch", captured, "amount_mismatch"],
    ["an unknown order", captured, "unknown_order"],
    ["a second capture on a paid order", captured, "second_payment"],
    ["a capture on a cancelled order", captured, "paid_after_cancel"],
    ["a capture on a replaced checkout", captured, "paid_after_close"],
    ["an event we ignore", { event: "order.paid", payload: {} }, "ignored"],
  ])("doesn't send it after %s", async (_, body, outcome) => {
    const d = withReceipt(outcome);
    await handleRazorpayWebhook(webhook(body), d);
    expect(d.sendReceiptNow).not.toHaveBeenCalled();
  });

  it("still answers 200 when the send throws: the outbox keeps the receipt", async () => {
    const d = withReceipt("paid", new Error("database down"));
    expect(
      await answer(await handleRazorpayWebhook(webhook(captured), d)),
    ).toEqual({ status: 200, outcome: "paid" });
    expect(d.log).toHaveBeenCalledWith(
      expect.stringContaining("left for the outbox sweep"),
    );
  });

  it("doesn't try without a Razorpay order id", async () => {
    const d = withReceipt("paid");
    const body = {
      ...captured,
      payload: {
        payment: {
          entity: { ...captured.payload.payment.entity, order_id: undefined },
        },
      },
    };
    await handleRazorpayWebhook(webhook(body), d);
    expect(d.sendReceiptNow).not.toHaveBeenCalled();
  });
});

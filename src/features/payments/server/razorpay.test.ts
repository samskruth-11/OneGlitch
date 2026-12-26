import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createRazorpayOrder, RAZORPAY_ORDERS_URL } = await import("./razorpay");

// Made-up values for tests only, shaped like Razorpay's.
const keys = {
  keyId: "rzp_test_FakeKey0123",
  keySecret: "fake-secret-0123456",
};
const receipt = "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f";

const reply = (status: number, body: unknown) =>
  vi.fn(async () => Response.json(body, { status }));

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("createRazorpayOrder", () => {
  it("creates an order: Basic auth, paise, INR, our order id as receipt", async () => {
    const fetch = reply(200, {
      id: "order_Fake123",
      entity: "order",
      amount: 12550,
      currency: "INR",
      receipt,
      status: "created",
    });

    const result = await createRazorpayOrder(
      { amountPaise: 12550, receipt },
      { keys, fetch },
    );

    expect(result).toEqual({
      ok: true,
      order: { id: "order_Fake123", amountPaise: 12550, captureMinutes: 12 },
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RAZORPAY_ORDERS_URL);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      `Basic ${btoa(`${keys.keyId}:${keys.keySecret}`)}`,
    );
    expect(JSON.parse(init.body as string)).toEqual({
      amount: 12550,
      currency: "INR",
      receipt,
      // Captured only within 12 minutes of a payment's start; later ones
      // are refunded by Razorpay (the checkout's replacement rule needs it).
      payment: {
        capture: "automatic",
        capture_options: {
          automatic_expiry_period: 12,
          manual_expiry_period: 12,
          refund_speed: "normal",
        },
      },
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("calls Razorpay's no (a 400, wrong keys or a reused receipt) rejected, logging only its code", async () => {
    const fetch = reply(400, {
      error: {
        code: "BAD_REQUEST_ERROR",
        description: "Duplicate request",
      },
    });

    expect(
      await createRazorpayOrder(
        { amountPaise: 12550, receipt },
        { keys, fetch },
      ),
    ).toEqual({ ok: false, reason: "rejected" });
    expect(logged).toHaveBeenCalledWith(
      "razorpay: create order failed (400 BAD_REQUEST_ERROR)",
    );
    expect(JSON.stringify(logged.mock.calls)).not.toContain(keys.keySecret);
  });

  it.each([
    ["a 5xx", reply(503, { error: { code: "SERVER_ERROR" } })],
    [
      "no response (offline or timed out)",
      vi.fn(async () => {
        throw new DOMException("timed out", "TimeoutError");
      }),
    ],
    ["a reply we don't understand", reply(200, { id: "not-an-order" })],
    [
      "a different amount than asked for",
      reply(200, { id: "order_Fake123", amount: 100, currency: "INR" }),
    ],
    ["a body that isn't JSON", vi.fn(async () => new Response("<html>"))],
  ])("calls %s unavailable", async (_, fetch) => {
    expect(
      await createRazorpayOrder(
        { amountPaise: 12550, receipt },
        { keys, fetch },
      ),
    ).toEqual({ ok: false, reason: "unavailable" });
  });

  it.each([
    ["under ₹1", 99],
    ["not whole paise", 120.5],
  ])(
    "refuses an amount %s without calling Razorpay",
    async (_, amountPaise) => {
      const fetch = vi.fn();
      expect(
        await createRazorpayOrder({ amountPaise, receipt }, { keys, fetch }),
      ).toEqual({ ok: false, reason: "rejected" });
      expect(fetch).not.toHaveBeenCalled();
    },
  );
});

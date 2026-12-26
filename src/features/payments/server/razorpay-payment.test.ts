import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { fetchPaymentStatus } = await import("./razorpay-payment");

// Made-up values for tests only, shaped like Razorpay's.
const keys = {
  keyId: "rzp_test_FakeKey0123",
  keySecret: "fake-secret-0123456",
};

const reply = (status: number, body: unknown) =>
  vi.fn(async () => Response.json(body, { status }));

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("fetchPaymentStatus", () => {
  it("asks Razorpay for one payment with Basic auth", async () => {
    const fetch = reply(200, {
      id: "pay_Fake1",
      status: "authorized",
      order_id: "order_Fake1",
    });

    expect(await fetchPaymentStatus("pay_Fake1", { keys, fetch })).toEqual({
      ok: true,
      status: "authorized",
      razorpayOrderId: "order_Fake1",
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.razorpay.com/v1/payments/pay_Fake1");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      `Basic ${btoa(`${keys.keyId}:${keys.keySecret}`)}`,
    );
    expect(init.cache).toBe("no-store");
  });

  it("refuses an id that isn't a payment's, without calling out", async () => {
    const fetch = reply(200, { status: "captured" });
    for (const id of ["", "pay_x/../orders", "order_Fake1", "pay_"]) {
      expect(await fetchPaymentStatus(id, { keys, fetch })).toEqual({
        ok: false,
      });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("can't say when Razorpay refuses, logging only status and code", async () => {
    const fetch = reply(400, {
      error: { code: "BAD_REQUEST_ERROR", description: "secret detail" },
    });
    expect(await fetchPaymentStatus("pay_Fake1", { keys, fetch })).toEqual({
      ok: false,
    });
    expect(logged).toHaveBeenCalledWith(
      "razorpay: fetch payment failed (400 BAD_REQUEST_ERROR)",
    );
  });

  it("can't say with no answer or an odd one", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(
      await fetchPaymentStatus("pay_Fake1", { keys, fetch: offline }),
    ).toEqual({ ok: false });
    expect(
      await fetchPaymentStatus("pay_Fake1", {
        keys,
        fetch: reply(200, { id: "pay_Fake1" }),
      }),
    ).toEqual({ ok: false });
  });
});

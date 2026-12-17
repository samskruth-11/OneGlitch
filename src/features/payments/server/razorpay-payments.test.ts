import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { fetchOrderPayments, paymentsState } =
  await import("./razorpay-payments");

// Made-up values for tests only, shaped like Razorpay's.
const keys = {
  keyId: "rzp_test_FakeKey0123",
  keySecret: "fake-secret-0123456",
};

const reply = (status: number, body: unknown) =>
  vi.fn(async () => Response.json(body, { status }));
/** Razorpay's answer: a collection of payments with these statuses. */
const payments = (...statuses: string[]) => ({
  entity: "collection",
  count: statuses.length,
  items: statuses.map((status, i) => ({ id: `pay_Fake${i}`, status })),
});

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("paymentsState", () => {
  it.each([
    [[], "none"],
    [["failed"], "none"],
    [["failed", "refunded"], "none"],
    [["created"], "in_progress"],
    [["failed", "created"], "in_progress"],
    [["captured"], "paid"],
    [["authorized"], "paid"],
    // One went through: that's what counts, whatever else was tried.
    [["failed", "created", "captured"], "paid"],
    // A status Razorpay adds later: wait, never "go ahead and pay again".
    [["pending_review"], "in_progress"],
  ] as const)("%j → %s", (statuses, state) => {
    expect(paymentsState(statuses.map((status) => ({ status })))).toBe(state);
  });

  // A try the shopper walked away from can sit in "created". Without a
  // limit it would refuse their changed cart for ever (found in a code
  // review, 15 Dec 2026).
  it("stops counting an unfinished payment as on its way after 20 minutes", () => {
    const now = Date.parse("2026-12-15T10:00:00Z");
    const startedAgo = (minutes: number) => ({
      status: "created",
      created_at: Math.floor(now / 1000) - minutes * 60,
    });

    expect(paymentsState([startedAgo(19)], now)).toBe("in_progress");
    expect(paymentsState([startedAgo(21)], now)).toBe("none");
    // An old try and a recent one: the recent one counts.
    expect(paymentsState([startedAgo(90), startedAgo(2)], now)).toBe(
      "in_progress",
    );
    // Money taken is money taken, however long ago.
    expect(paymentsState([{ status: "captured", created_at: 1 }], now)).toBe(
      "paid",
    );
  });
});

describe("fetchOrderPayments", () => {
  it("asks Razorpay for the order's payments with Basic auth", async () => {
    const fetch = reply(200, payments("failed", "captured"));

    expect(await fetchOrderPayments("order_Fake123", { keys, fetch })).toEqual({
      ok: true,
      state: "paid",
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://api.razorpay.com/v1/orders/order_Fake123/payments",
    );
    expect(init.method).toBeUndefined(); // GET
    expect(new Headers(init.headers).get("Authorization")).toBe(
      `Basic ${btoa(`${keys.keyId}:${keys.keySecret}`)}`,
    );
    expect(init.cache).toBe("no-store");
  });

  it("says none for an order nobody has tried to pay", async () => {
    const fetch = reply(200, payments());
    expect(await fetchOrderPayments("order_Fake123", { keys, fetch })).toEqual({
      ok: true,
      state: "none",
    });
  });

  it("refuses an id that isn't a Razorpay order's, without calling out", async () => {
    const fetch = reply(200, payments("captured"));
    for (const id of ["", "order_x/../../payments", "pay_Fake1", "order_"]) {
      expect(await fetchOrderPayments(id, { keys, fetch })).toEqual({
        ok: false,
      });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["Razorpay refuses (wrong keys, unknown order)", 400],
    ["Razorpay is down", 503],
  ])(
    "can't say when %s, and logs only the status and code",
    async (_, status) => {
      const fetch = reply(status, {
        error: { code: "BAD_REQUEST_ERROR", description: "secret detail" },
      });

      expect(
        await fetchOrderPayments("order_Fake123", { keys, fetch }),
      ).toEqual({
        ok: false,
      });
      expect(logged).toHaveBeenCalledWith(
        `razorpay: fetch order payments failed (${status} BAD_REQUEST_ERROR)`,
      );
    },
  );

  it("can't say when there's no answer (offline, timeout)", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await fetchOrderPayments("order_Fake123", { keys, fetch })).toEqual({
      ok: false,
    });
  });

  it("can't say when the answer isn't the shape the docs give", async () => {
    const fetch = reply(200, { entity: "collection" });
    expect(await fetchOrderPayments("order_Fake123", { keys, fetch })).toEqual({
      ok: false,
    });
  });
});

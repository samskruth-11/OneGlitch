import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { fetchOrderPayments, hasAuthorized, paymentsState } =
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
    [["refunded"], "none"],
    [["created"], "in_progress"],
    // A failed try can still be authorised late, and captured.
    [["failed"], "in_progress"],
    // Authorised is not paid: the capture hasn't happened yet.
    [["authorized"], "in_progress"],
    [["captured"], "paid"],
    // One went through: that's what counts, whatever else was tried.
    [["failed", "created", "captured"], "paid"],
    // A status Razorpay adds later: wait, never "go ahead and pay again".
    [["pending_review"], "in_progress"],
  ] as const)("%j → %s", (statuses, state) => {
    expect(paymentsState(statuses.map((status) => ({ status })))).toBe(state);
  });

  // Razorpay captures our orders' payments only within 12 minutes of their
  // start (razorpay.ts); after that nothing can be captured, and a try the
  // shopper walked away from mustn't hold their changed cart for ever.
  it.each(["created", "failed", "authorized"])(
    "counts a %s payment as in progress for 15 minutes from its start",
    (status) => {
      const now = Date.parse("2026-12-24T10:00:00Z");
      const startedAgo = (minutes: number) => ({
        status,
        created_at: Math.floor(now / 1000) - minutes * 60,
      });

      expect(paymentsState([startedAgo(14)], now)).toBe("in_progress");
      expect(paymentsState([startedAgo(16)], now)).toBe("none");
      // An old try and a recent one: the recent one counts.
      expect(paymentsState([startedAgo(90), startedAgo(2)], now)).toBe(
        "in_progress",
      );
    },
  );

  it("never calls an authorised payment paid", () => {
    const now = Date.parse("2026-12-24T10:00:00Z");
    expect(
      paymentsState(
        [{ status: "authorized", created_at: Math.floor(now / 1000) - 60 }],
        now,
      ),
    ).not.toBe("paid");
    // Money taken is money taken, however long ago.
    expect(paymentsState([{ status: "captured", created_at: 1 }], now)).toBe(
      "paid",
    );
  });
});

// Razorpay orders made before our 12-minute window keep Razorpay's default:
// an authorised payment can be captured for up to 3 days.
describe("a Razorpay order made with Razorpay's default capture window", () => {
  const now = Date.parse("2026-12-24T10:00:00Z");
  const ago = (minutes: number, status: string) => ({
    status,
    created_at: Math.floor(now / 1000) - minutes * 60,
  });

  it("counts an authorised payment as in progress for 3 days", () => {
    expect(paymentsState([ago(60 * 24, "authorized")], now, null)).toBe(
      "in_progress",
    );
    expect(hasAuthorized([ago(60 * 24, "authorized")], now, null)).toBe(true);
    expect(paymentsState([ago(60 * 24 * 3 + 1, "authorized")], now, null)).toBe(
      "none",
    );
  });

  it("keeps the 15 minutes for other tries", () => {
    expect(paymentsState([ago(16, "failed")], now, null)).toBe("none");
    expect(paymentsState([ago(14, "created")], now, null)).toBe("in_progress");
  });

  it("is our 12 minutes for orders made with the short window", () => {
    expect(paymentsState([ago(60, "authorized")], now, 12)).toBe("none");
  });
});

describe("hasAuthorized", () => {
  it("is an authorised payment from the last 15 minutes only", () => {
    const now = Date.parse("2026-12-24T10:00:00Z");
    const ago = (minutes: number, status = "authorized") => ({
      status,
      created_at: Math.floor(now / 1000) - minutes * 60,
    });
    expect(hasAuthorized([ago(2)], now)).toBe(true);
    // Past the capture window Razorpay refunds it instead.
    expect(hasAuthorized([ago(16)], now)).toBe(false);
    expect(hasAuthorized([ago(2, "captured"), ago(2, "failed")], now)).toBe(
      false,
    );
  });
});

describe("fetchOrderPayments", () => {
  it("asks Razorpay for the order's payments with Basic auth", async () => {
    const fetch = reply(200, payments("failed", "captured"));

    expect(await fetchOrderPayments("order_Fake123", { keys, fetch })).toEqual({
      ok: true,
      state: "paid",
      authorized: false,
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
      authorized: false,
    });
  });

  it("says when a payment is authorised and waiting to be captured", async () => {
    const fetch = reply(200, payments("failed", "authorized"));
    expect(await fetchOrderPayments("order_Fake123", { keys, fetch })).toEqual({
      ok: true,
      state: "in_progress",
      authorized: true,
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

  // A Razorpay order Razorpay doesn't have (another account or key, never
  // really made) can take no payment. Failing closed on it held the cart,
  // and the phone at that shop, for ever (a second review, 24 Dec 2026).
  it.each([
    [
      "400, the id doesn't exist",
      400,
      {
        error: {
          code: "BAD_REQUEST_ERROR",
          description: "The id provided does not exist",
          field: "id",
        },
      },
    ],
    ["404", 404, { error: { code: "NOT_FOUND" } }],
  ])(
    "says none for an order Razorpay doesn't know (%s)",
    async (_, status, body) => {
      const fetch = reply(status, body);
      expect(
        await fetchOrderPayments("order_Fake123", { keys, fetch }),
      ).toEqual({
        ok: true,
        state: "none",
        authorized: false,
      });
    },
  );

  it("still can't say when the keys are wrong (401)", async () => {
    const fetch = reply(401, {
      error: {
        code: "BAD_REQUEST_ERROR",
        description: "Authentication failed",
      },
    });
    expect(await fetchOrderPayments("order_Fake123", { keys, fetch })).toEqual({
      ok: false,
    });
  });

  it.each([
    ["Razorpay refuses something else", 400],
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

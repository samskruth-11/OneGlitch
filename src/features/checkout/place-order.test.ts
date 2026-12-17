import { describe, expect, it, vi } from "vitest";
import { fromRefusal, type OrderDatabase, placeOrder } from "./place-order";

const request = {
  checkoutKey: "3b241101-e2bb-4255-8caf-4136c566a962",
  shop: "kesari-oven",
  customer: {
    name: " Asha ",
    phone: "+91 98765 43210",
    email: "asha@example.com",
    house: " 12, Sai Residency",
    street: "2nd Cross,  Vidyanagar",
    landmark: "Near the bus stop",
    pinCode: "580 021",
  },
  lines: [{ slug: "ladi-pav", quantity: 2 }],
};
/** The request's four address fields as the database gets them: one text. */
const joined =
  "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021";
const order = { orderId: "o-1", viewToken: "a".repeat(32), totalPaise: 8000 };

function fakeDatabase(overrides: Partial<OrderDatabase> = {}) {
  const calls: string[] = [];
  const db = {
    allowCheckout: vi.fn(async () => {
      calls.push("allowCheckout");
      return true;
    }),
    createOrder: vi.fn(async () => {
      calls.push("createOrder");
      return { order, refusal: null };
    }),
    findOrder: vi.fn(async () => null),
    ...overrides,
  } satisfies OrderDatabase;
  return { db, calls };
}

describe("placeOrder", () => {
  it("checks the rate limit first, then saves the cleaned request", async () => {
    const { db, calls } = fakeDatabase();

    expect(await placeOrder(request, "203.0.113.7", db)).toEqual({
      ok: true,
      ...order,
    });
    expect(calls).toEqual(["allowCheckout", "createOrder"]);
    expect(db.allowCheckout).toHaveBeenCalledWith("9876543210", "203.0.113.7");
    // The database gets one address text, joined here on the server; the
    // four fields themselves go no further (toHaveBeenCalledWith is exact).
    expect(db.createOrder).toHaveBeenCalledWith({
      ...request,
      customer: {
        name: "Asha",
        phone: "9876543210",
        email: "asha@example.com",
        address: joined,
      },
    });
  });

  it("saves an address without a landmark as three lines", async () => {
    const { db } = fakeDatabase();
    const { landmark, ...customer } = request.customer;

    await placeOrder({ ...request, customer }, null, db);

    expect(landmark).toBeTruthy();
    expect(db.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: expect.objectContaining({
          address: "12, Sai Residency\n2nd Cross, Vidyanagar\n580021",
        }),
      }),
    );
  });

  it("returns a message per bad field and never reaches the database", async () => {
    const { db, calls } = fakeDatabase();

    expect(
      await placeOrder(
        {
          ...request,
          customer: {
            name: "",
            phone: "123",
            email: "",
            house: "  ",
            street: "",
            landmark: "a".repeat(101),
            pinCode: "58002",
          },
        },
        null,
        db,
      ),
    ).toEqual({
      ok: false,
      reason: "invalid_customer",
      fieldErrors: {
        name: "Enter your name.",
        phone: "Enter a 10-digit Indian mobile number.",
        email: "Enter your email address.",
        house: "Enter your flat or house number.",
        street: "Enter your street and area.",
        landmark: "Use at most 100 characters.",
        pinCode: "Enter a 6-digit PIN code, like 580021.",
      },
    });
    expect(calls).toEqual([]);
  });

  // A page loaded before this change still sends one `address` box. It's
  // refused whole: nothing is saved from half an address.
  it("refuses the old shape, one address box, and saves nothing", async () => {
    const { db, calls } = fakeDatabase();
    const { name, phone, email } = request.customer;

    expect(
      await placeOrder(
        {
          ...request,
          customer: { name, phone, email, address: "12 MG Road, Hubballi" },
        },
        null,
        db,
      ),
    ).toEqual({
      ok: false,
      reason: "invalid_customer",
      fieldErrors: {
        house: "Enter your flat or house number.",
        street: "Enter your street and area.",
        pinCode: "Enter your PIN code.",
      },
    });
    expect(calls).toEqual([]);
  });

  it("never takes an address text from the browser, only the four fields", async () => {
    const { db } = fakeDatabase();

    await placeOrder(
      {
        ...request,
        customer: { ...request.customer, address: "Somewhere else entirely" },
      },
      null,
      db,
    );

    expect(db.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: expect.objectContaining({ address: joined }),
      }),
    );
  });

  it.each([
    ["a bad line", { lines: [{ slug: "ladi-pav", quantity: 0 }] }],
    ["no shop", { shop: undefined }],
    ["not an object", null],
  ])("calls %s an out-of-date cart", async (_, change) => {
    const { db, calls } = fakeDatabase();
    const input = change === null ? null : { ...request, ...change };

    expect(await placeOrder(input, null, db)).toEqual({
      ok: false,
      reason: "invalid_cart",
    });
    expect(calls).toEqual([]);
  });

  it("stops at the rate limit without saving anything", async () => {
    const { db, calls } = fakeDatabase({ allowCheckout: async () => false });

    expect(await placeOrder(request, null, db)).toEqual({
      ok: false,
      reason: "rate_limited",
    });
    expect(calls).toEqual([]);
  });

  it("explains the database's refusal", async () => {
    const { db } = fakeDatabase({
      createOrder: async () => ({
        order: null,
        refusal: { message: "sold_out", details: "ladi-pav" },
      }),
    });

    expect(await placeOrder(request, null, db)).toEqual({
      ok: false,
      reason: "sold_out",
      slugs: ["ladi-pav"],
    });
  });

  it.each([
    ["the rate limit", { allowCheckout: () => Promise.reject(new Error("x")) }],
    ["the order", { createOrder: () => Promise.reject(new Error("x")) }],
  ])("reports %s failing as unavailable", async (_, overrides) => {
    const { db } = fakeDatabase(overrides);

    expect(await placeOrder(request, null, db)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("fromRefusal", () => {
  it.each([
    [
      { message: "unknown_product", details: "a,b" },
      { ok: false, reason: "unknown_product", slugs: ["a", "b"] },
    ],
    [
      { message: "sold_out", details: null },
      { ok: false, reason: "sold_out", slugs: [] },
    ],
    [{ message: "unknown_shop" }, { ok: false, reason: "unknown_shop" }],
    [{ message: "total_too_large" }, { ok: false, reason: "total_too_large" }],
    // With the saved order's id as the detail (create_order_replay_rules)…
    [
      {
        message: "checkout_key_reused",
        details: "8b1f7c56-3c1e-4d8a-9a51-2f4b0c9d1e23",
      },
      {
        ok: false,
        reason: "checkout_key_reused",
        previousOrderId: "8b1f7c56-3c1e-4d8a-9a51-2f4b0c9d1e23",
      },
    ],
    // …and without one, or with something that isn't an order id.
    [
      { message: "checkout_key_reused" },
      { ok: false, reason: "checkout_key_reused", previousOrderId: null },
    ],
    [
      { message: "checkout_key_reused", details: "not-an-id" },
      { ok: false, reason: "checkout_key_reused", previousOrderId: null },
    ],
    [{ message: "empty_cart" }, { ok: false, reason: "invalid_cart" }],
    [
      { message: 'new row violates check constraint "x"' },
      { ok: false, reason: "unavailable" },
    ],
  ])("%o → %o", (refusal, expected) => {
    expect(fromRefusal(refusal)).toEqual(expected);
  });
});

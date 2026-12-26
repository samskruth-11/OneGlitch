import { describe, expect, it, vi } from "vitest";
import {
  admit,
  fromOutcome,
  fromRefusal,
  type OrderDatabase,
  type PlaceOutcome,
  placeChecked,
} from "./place-order";

const PAV = "11111111-1111-4111-8111-111111111111";
const ORDER = "8b1f7c56-3c1e-4d8a-9a51-2f4b0c9d1e23";
const TOKEN = "a".repeat(32);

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
  lines: [{ productId: PAV, quantity: 2 }],
  shownTotalPaise: 8000,
  acceptedQuote: null,
};
/** The request's four address fields as the database gets them: one text. */
const joined =
  "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021";

const placed: PlaceOutcome = {
  outcome: "placed",
  orderId: ORDER,
  viewToken: TOKEN,
  totalPaise: 8000,
  razorpayOrderId: null,
  samePhone: true,
  ownCart: true,
  captureMinutes: null,
};

function fakeDatabase(overrides: Partial<OrderDatabase> = {}) {
  return {
    allowCheckout: vi.fn(async () => true),
    placeOrder: vi.fn(async () => ({ outcome: placed, refusal: null })),
    findOrder: vi.fn(async () => null),
    closeCheckout: vi.fn(async () => true),
    openPaymentWindow: vi.fn(async () => null),
    ...overrides,
  } satisfies OrderDatabase;
}

describe("admit", () => {
  it("checks the request, then the rate limit, and gives the cleaned request", async () => {
    const db = fakeDatabase();

    const admitted = await admit(request, "203.0.113.7", db);

    expect(db.allowCheckout).toHaveBeenCalledWith("9876543210", "203.0.113.7");
    // One address text, joined here on the server; the four fields
    // themselves go no further.
    expect(admitted).toEqual({
      ok: true,
      request: {
        ...request,
        customer: {
          name: "Asha",
          phone: "9876543210",
          email: "asha@example.com",
          address: joined,
        },
      },
    });
  });

  it("saves an address without a landmark as three lines", async () => {
    const { landmark, ...customer } = request.customer;
    const admitted = await admit(
      { ...request, customer },
      null,
      fakeDatabase(),
    );

    expect(landmark).toBeTruthy();
    expect(admitted).toMatchObject({
      request: {
        customer: {
          address: "12, Sai Residency\n2nd Cross, Vidyanagar\n580021",
        },
      },
    });
  });

  it("returns a message per bad field and never reaches the database", async () => {
    const db = fakeDatabase();

    expect(
      await admit(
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
    expect(db.allowCheckout).not.toHaveBeenCalled();
  });

  // A page loaded before this change still sends one `address` box. It's
  // refused whole: nothing is saved from half an address.
  it("refuses the old shape, one address box", async () => {
    const { name, phone, email } = request.customer;
    expect(
      await admit(
        {
          ...request,
          customer: { name, phone, email, address: "12 MG Road, Hubballi" },
        },
        null,
        fakeDatabase(),
      ),
    ).toMatchObject({ ok: false, reason: "invalid_customer" });
  });

  it("never takes an address text from the browser, only the four fields", async () => {
    const admitted = await admit(
      {
        ...request,
        customer: { ...request.customer, address: "Somewhere else entirely" },
      },
      null,
      fakeDatabase(),
    );
    expect(admitted).toMatchObject({
      request: { customer: { address: joined } },
    });
  });

  it.each([
    ["a bad line", { lines: [{ productId: PAV, quantity: 0 }] }],
    // A page from before carts held ids sends slugs: refused whole.
    ["a line by slug", { lines: [{ slug: "ladi-pav", quantity: 1 }] }],
    [
      "a product id that isn't one",
      { lines: [{ productId: "x", quantity: 1 }] },
    ],
    ["a product listed twice", { lines: [request.lines[0], request.lines[0]] }],
    ["no total shown", { shownTotalPaise: undefined }],
    ["a quote that isn't an id", { acceptedQuote: "yes" }],
    ["no shop", { shop: undefined }],
    ["not an object", null],
  ])("calls %s an out-of-date cart", async (_, change) => {
    const db = fakeDatabase();
    const input = change === null ? null : { ...request, ...change };

    expect(await admit(input, null, db)).toEqual({
      ok: false,
      reason: "invalid_cart",
    });
    expect(db.allowCheckout).not.toHaveBeenCalled();
  });

  it("stops at the rate limit", async () => {
    const db = fakeDatabase({ allowCheckout: async () => false });
    expect(await admit(request, null, db)).toEqual({
      ok: false,
      reason: "rate_limited",
    });
  });

  it("reports the rate limit failing as unavailable", async () => {
    const db = fakeDatabase({
      allowCheckout: () => Promise.reject(new Error("down")),
    });
    expect(await admit(request, null, db)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("placeChecked", () => {
  const checked = {
    ...request,
    customer: {
      name: "Asha",
      phone: "9876543210",
      email: "asha@example.com",
      address: joined,
    },
  };

  it("asks place_order for the cart's checkout", async () => {
    const db = fakeDatabase();
    expect(await placeChecked(checked, db)).toEqual({
      ok: true,
      order: { orderId: ORDER, viewToken: TOKEN, totalPaise: 8000 },
      paid: false,
      resumed: false,
    });
    expect(db.placeOrder).toHaveBeenCalledWith(checked, []);
  });

  it("explains the database's refusal, by product id", async () => {
    const db = fakeDatabase({
      placeOrder: async () => ({
        outcome: null,
        refusal: { message: "sold_out", details: PAV },
      }),
    });
    expect(await placeChecked(checked, db)).toEqual({
      ok: false,
      reason: "sold_out",
      productIds: [PAV],
    });
  });

  it("reports the database failing as unavailable", async () => {
    const db = fakeDatabase({
      placeOrder: () => Promise.reject(new Error("down")),
    });
    expect(await placeChecked(checked, db)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("fromOutcome", () => {
  const row = (change: Partial<PlaceOutcome>): PlaceOutcome => ({
    ...placed,
    ...change,
  });

  it.each([
    ["placed", false, false],
    ["resumed", false, true],
    ["paid", true, false],
  ] as const)(
    "%s → the order (paid: %s, resumed: %s)",
    (outcome, paid, resumed) => {
      expect(fromOutcome(row({ outcome }))).toEqual({
        ok: true,
        order: { orderId: ORDER, viewToken: TOKEN, totalPaise: 8000 },
        paid,
        resumed,
      });
    },
  );

  it("already_paid → paid_earlier, with the page token for the same phone", () => {
    expect(fromOutcome(row({ outcome: "already_paid" }))).toEqual({
      ok: false,
      reason: "paid_earlier",
      orderId: ORDER,
      viewToken: TOKEN,
    });
  });

  // The database gives the token only for the same phone; if it ever sent
  // one anyway, it still doesn't reach another phone.
  it("already_paid for another phone → no page token", () => {
    expect(
      fromOutcome(row({ outcome: "already_paid", samePhone: false })),
    ).toEqual({
      ok: false,
      reason: "paid_earlier",
      orderId: ORDER,
      viewToken: null,
    });
  });

  it("in_progress, phone_busy and reconcile", () => {
    expect(fromOutcome(row({ outcome: "in_progress" }))).toEqual({
      ok: false,
      reason: "payment_in_progress",
    });
    // Another cart's order: nothing about it goes further.
    expect(fromOutcome(row({ outcome: "phone_busy", ownCart: false }))).toEqual(
      { ok: false, reason: "phone_busy" },
    );
    expect(
      fromOutcome(
        row({
          outcome: "reconcile",
          viewToken: null,
          totalPaise: null,
          razorpayOrderId: "order_Fake1",
          samePhone: true,
          ownCart: false,
          captureMinutes: 12,
        }),
      ),
    ).toEqual({
      ok: false,
      reason: "reconcile",
      orderId: ORDER,
      razorpayOrderId: "order_Fake1",
      samePhone: true,
      ownCart: false,
      captureMinutes: 12,
    });
  });

  it("an outcome it doesn't know, or one missing its token → unavailable", () => {
    expect(fromOutcome(row({ outcome: "surprise" }))).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(fromOutcome(row({ viewToken: null }))).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("fromRefusal", () => {
  it.each([
    [
      { message: "unknown_product", details: `${PAV},not-an-id` },
      { ok: false, reason: "unknown_product", productIds: [PAV] },
    ],
    [
      { message: "sold_out", details: null },
      { ok: false, reason: "sold_out", productIds: [] },
    ],
    [{ message: "unknown_shop" }, { ok: false, reason: "unknown_shop" }],
    [{ message: "total_too_large" }, { ok: false, reason: "total_too_large" }],
    [{ message: "empty_cart" }, { ok: false, reason: "invalid_cart" }],
    [
      { message: 'new row violates check constraint "x"' },
      { ok: false, reason: "unavailable" },
    ],
  ])("%o → %o", (refusal, expected) => {
    expect(fromRefusal(refusal)).toEqual(expected);
  });
});

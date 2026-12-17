import { describe, expect, it } from "vitest";
import { z } from "zod";
import { MAX_QUANTITY } from "@/features/cart/quantity";
import {
  addressFields,
  checkoutRequestSchema,
  CUSTOMER_FIELDS,
  customerSchema,
  formatDeliveryAddress,
  MAX_ADDRESS_LENGTH,
  MAX_ORDER_LINES,
  normalizeIndianMobile,
} from "./checkout-schema";

const PIN_MESSAGE = "Enter a 6-digit PIN code, like 580021.";

const customer = {
  name: "Asha Kulkarni",
  phone: "98765 43210",
  email: "asha@example.com",
  house: "12, Sai Residency",
  street: "2nd Cross, Vidyanagar",
  landmark: "Near the bus stop",
  pinCode: "580021",
};
const request = {
  checkoutKey: "3b241101-e2bb-4255-8caf-4136c566a962",
  shop: "kesari-oven",
  customer,
  lines: [{ slug: "ladi-pav", quantity: 2 }],
};

describe("normalizeIndianMobile", () => {
  it.each([
    ["9876543210", "9876543210"],
    ["98765 43210", "9876543210"],
    ["+91 98765-43210", "9876543210"],
    ["+919876543210", "9876543210"],
    ["919876543210", "9876543210"],
    ["09876543210", "9876543210"],
    ["(987) 654-3210", "9876543210"],
  ])("%s → %s", (typed, expected) => {
    expect(normalizeIndianMobile(typed)).toBe(expected);
  });

  it("leaves numbers it can't read for the check to refuse", () => {
    expect(normalizeIndianMobile("+1 555 0100")).toBe("+15550100");
    expect(normalizeIndianMobile("5876543210")).toBe("5876543210");
  });
});

describe("addressFields", () => {
  const schema = z.object(addressFields);
  const address = {
    house: "12, Sai Residency",
    street: "2nd Cross, Vidyanagar",
    landmark: "Near the bus stop",
    pinCode: "580021",
  };

  it("trims each field and makes line breaks and runs of spaces one space", () => {
    expect(
      schema.parse({
        house: "  12,\nSai   Residency ",
        street: "\t2nd Cross,  Vidyanagar\r\n",
        landmark: " Near the\nbus stop ",
        pinCode: " 580 021 ",
      }),
    ).toEqual(address);
  });

  it("takes an address with no landmark: left out or left blank", () => {
    const rest = { house: "7", street: "MG Road", pinCode: "580021" };
    expect(schema.parse(rest).landmark).toBe("");
    expect(schema.parse({ ...rest, landmark: "   " }).landmark).toBe("");
  });

  it.each([
    ["no house", { house: "  " }, "Enter your flat or house number."],
    [
      "a house over 100",
      { house: "a".repeat(101) },
      "Use at most 100 characters.",
    ],
    ["no street", { street: "" }, "Enter your street and area."],
    [
      "a street over 150",
      { street: "a".repeat(151) },
      "Use at most 150 characters.",
    ],
    [
      "a landmark over 100",
      { landmark: "a".repeat(101) },
      "Use at most 100 characters.",
    ],
    ["no PIN code", { pinCode: "" }, "Enter your PIN code."],
    ["a PIN code of 5 digits", { pinCode: "58002" }, PIN_MESSAGE],
    ["a PIN code of 7 digits", { pinCode: "5800211" }, PIN_MESSAGE],
    ["a PIN code starting with 0", { pinCode: "080021" }, PIN_MESSAGE],
    ["a PIN code with a letter", { pinCode: "58002A" }, PIN_MESSAGE],
    // Digits from another script: \d would let these through in some
    // engines; the database and the shop expect 0-9.
    ["a PIN code in Devanagari digits", { pinCode: "५८००२१" }, PIN_MESSAGE],
  ])("refuses %s", (_, change, message) => {
    const result = schema.safeParse({ ...address, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});

describe("formatDeliveryAddress", () => {
  it("puts each part on its own line, the landmark named, the PIN code last", () => {
    expect(
      formatDeliveryAddress({
        house: "12, Sai Residency",
        street: "2nd Cross, Vidyanagar",
        landmark: "Near the bus stop",
        pinCode: "580021",
      }),
    ).toBe(
      "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021",
    );
  });

  it("leaves the landmark's line out when there is none", () => {
    expect(
      formatDeliveryAddress({
        house: "12, Sai Residency",
        street: "2nd Cross, Vidyanagar",
        landmark: "",
        pinCode: "580021",
      }),
    ).toBe("12, Sai Residency\n2nd Cross, Vidyanagar\n580021");
  });

  // deliveries.address: char_length between 10 and 500 (migration
  // create_orders). Whatever passes the fields' rules must fit.
  it("always fits the database's 10 to 500 characters", () => {
    const schema = z.object(addressFields);
    const shortest = schema.parse({
      house: "7",
      street: "A",
      pinCode: "580021",
    });
    const longest = schema.parse({
      house: "a".repeat(100),
      street: "b".repeat(150),
      landmark: "c".repeat(100),
      pinCode: "580021",
    });
    expect(formatDeliveryAddress(shortest)).toHaveLength(10);
    expect(formatDeliveryAddress(longest)).toHaveLength(369);
    expect(formatDeliveryAddress(longest).length).toBeLessThanOrEqual(
      MAX_ADDRESS_LENGTH,
    );
  });
});

describe("customerSchema", () => {
  it("trims the name, email and address fields and cleans the phone", () => {
    expect(
      customerSchema.parse({
        name: "  Asha  ",
        phone: "+91 98765 43210",
        email: "  asha@example.com ",
        house: " 12 ",
        street: "  MG Road ",
        landmark: "",
        pinCode: "580 021",
      }),
    ).toEqual({
      name: "Asha",
      phone: "9876543210",
      email: "asha@example.com",
      // Still four fields here: the form shows them; only the request joins.
      house: "12",
      street: "MG Road",
      landmark: "",
      pinCode: "580021",
    });
  });

  it("lists its fields in the form's order, for focusing the first wrong one", () => {
    expect(CUSTOMER_FIELDS).toEqual([
      "name",
      "phone",
      "email",
      "house",
      "street",
      "landmark",
      "pinCode",
    ]);
  });

  it.each([
    ["an empty name", { name: "   " }, "Enter your name."],
    [
      "a name over 100",
      { name: "a".repeat(101) },
      "Use at most 100 characters.",
    ],
    [
      "a number no mobile starts with",
      { phone: "58765 43210" },
      "Enter a 10-digit Indian mobile number.",
    ],
    [
      "a short phone",
      { phone: "98765" },
      "Enter a 10-digit Indian mobile number.",
    ],
    [
      "a foreign phone",
      { phone: "+1 555 010 0100" },
      "Enter a 10-digit Indian mobile number.",
    ],
    ["no email", { email: "  " }, "Enter your email address."],
    [
      "an email without a domain",
      { email: "asha@" },
      "Check the email address: it should look like name@example.com.",
    ],
    [
      "an email with a space",
      { email: "asha rao@example.com" },
      "Check the email address: it should look like name@example.com.",
    ],
    [
      "an email over 254",
      { email: `${"a".repeat(250)}@x.in` },
      "Use at most 254 characters.",
    ],
    // The address fields' own cases are under "addressFields" above.
    ["a PIN code that isn't one", { pinCode: "5800" }, PIN_MESSAGE],
  ])("refuses %s", (_, change, message) => {
    const result = customerSchema.safeParse({ ...customer, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});

describe("checkoutRequestSchema", () => {
  it("accepts a well-formed request and joins its address into one text", () => {
    expect(checkoutRequestSchema.parse(request).customer).toEqual({
      name: "Asha Kulkarni",
      phone: "9876543210",
      email: "asha@example.com",
      address:
        "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021",
    });
  });

  it("refuses the old shape: one address box instead of the four fields", () => {
    const { name, phone, email } = customer;
    const result = checkoutRequestSchema.safeParse({
      ...request,
      customer: { name, phone, email, address: "12 MG Road, Hubballi" },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["customer", "house"],
      ["customer", "street"],
      ["customer", "pinCode"],
    ]);
  });

  it("drops anything else the browser sends, such as a price or total", () => {
    const parsed = checkoutRequestSchema.parse({
      ...request,
      total: 1,
      lines: [{ slug: "ladi-pav", quantity: 2, pricePaise: 1 }],
    });
    expect(parsed).not.toHaveProperty("total");
    expect(parsed.lines[0]).toEqual({ slug: "ladi-pav", quantity: 2 });
  });

  it.each([
    ["an empty cart", { lines: [] }],
    ["a quantity of 0", { lines: [{ slug: "ladi-pav", quantity: 0 }] }],
    [
      "a quantity over the cart's limit",
      { lines: [{ slug: "ladi-pav", quantity: MAX_QUANTITY + 1 }] },
    ],
    ["half a loaf", { lines: [{ slug: "ladi-pav", quantity: 1.5 }] }],
    [
      "a malformed product slug",
      { lines: [{ slug: "Ladi Pav", quantity: 1 }] },
    ],
    ["a malformed shop slug", { shop: "../admin" }],
    ["no checkout key", { checkoutKey: undefined }],
    ["a checkout key that isn't a UUID", { checkoutKey: "order-1" }],
    [
      "the same product twice",
      {
        lines: [
          { slug: "ladi-pav", quantity: 1 },
          { slug: "ladi-pav", quantity: 2 },
        ],
      },
    ],
    [
      "too many lines",
      {
        lines: Array.from({ length: MAX_ORDER_LINES + 1 }, (_, i) => ({
          slug: `p-${i}`,
          quantity: 1,
        })),
      },
    ],
  ])("refuses %s", (_, change) => {
    expect(
      checkoutRequestSchema.safeParse({ ...request, ...change }).success,
    ).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  type ProductInput,
  paiseToRupeesText,
  parseRupees,
  productSchema,
} from "./product-schema";

const CATEGORY = "2b8c6f4e-3d1a-4c5b-9e7f-1a2b3c4d5e6f";

const valid: ProductInput = {
  name: "  Ladi pav (6 pcs) ",
  price: "40",
  categoryId: CATEGORY,
  inStock: true,
  slug: " Ladi-Pav-6 ",
  imagePath: "kesari-oven/0b1c2d3e-4f50-4617-8899-aabbccddeeff.webp",
};

/** The first message for one field, or undefined. */
function messageFor(input: Partial<ProductInput>, field: keyof ProductInput) {
  const result = productSchema.safeParse({ ...valid, ...input });
  return result.success
    ? undefined
    : result.error.issues.find((issue) => issue.path[0] === field)?.message;
}

describe("parseRupees", () => {
  it.each([
    ["45", 4500],
    ["45.5", 4550],
    ["45.50", 4550],
    ["45.05", 4505],
    ["45.", 4500],
    ["0.01", 1],
    ["₹ 1,200.75", 120075],
    ["₹1200", 120000],
    [" 45 ", 4500],
    // Commas only where a thousands comma goes: Indian or Western grouping.
    ["1,00,000", 10000000],
    ["100,000", 10000000],
    ["12,345.5", 1234550],
  ])("%s → %i paise", (typed, paise) => {
    expect(parseRupees(typed)).toBe(paise);
  });

  // Commas and spaces used to be dropped wherever they
  // stood, so "45,50" (a decimal comma, or a slip of the finger) was saved
  // as ₹4,550 and "1 2" as ₹12. A price that can be read two ways is
  // refused, and the owner types it again.
  it.each(["45,50", "4,5", "1,2,3", "1 2", "1 200", "1,2000", ",500", "45,"])(
    "refuses the ambiguous %j",
    (typed) => {
      expect(parseRupees(typed)).toBeNull();
    },
  );

  it.each(["", "abc", "45.555", "-5", "1e3", ".5", "12345678", "4.5.0"])(
    "refuses %j",
    (typed) => {
      expect(parseRupees(typed)).toBeNull();
    },
  );
});

describe("paiseToRupeesText", () => {
  it.each([
    [4000, "40"],
    [4550, "45.50"],
    [4505, "45.05"],
    [1, "0.01"],
  ])("%i → %s", (paise, text) => {
    expect(paiseToRupeesText(paise)).toBe(text);
    expect(parseRupees(text)).toBe(paise);
  });
});

describe("productSchema", () => {
  it("trims, lowercases the slug and turns the price into paise", () => {
    expect(productSchema.parse(valid)).toEqual({
      name: "Ladi pav (6 pcs)",
      price: 4000,
      categoryId: CATEGORY,
      inStock: true,
      slug: "ladi-pav-6",
      imagePath: valid.imagePath,
    });
  });

  it("reads an empty category as none and accepts no photo", () => {
    const values = productSchema.parse({
      ...valid,
      categoryId: "",
      imagePath: null,
    });
    expect(values.categoryId).toBeNull();
    expect(values.imagePath).toBeNull();
  });

  it.each([
    ["name", { name: "   " }, "Enter the product's name."],
    ["name", { name: "x".repeat(101) }, "Use at most 100 characters."],
    ["price", { price: "" }, "Enter the price."],
    ["price", { price: "forty" }, "Enter a price like 45 or 45.50."],
    ["price", { price: "0" }, "The price must be at least ₹1."],
    // Razorpay's smallest order is ₹1.
    ["price", { price: "0.99" }, "The price must be at least ₹1."],
    ["price", { price: "100000.01" }, "The price can be at most ₹1,00,000."],
    ["categoryId", { categoryId: "breads" }, "Pick a category from the list."],
    ["slug", { slug: "" }, "Add the name used in the product's link."],
    ["slug", { slug: "ladi pav" }, "like ladi-pav-6"],
    ["slug", { slug: "a".repeat(61) }, "Use at most 60 characters."],
    ["imagePath", { imagePath: "../secret.webp" }, "Upload the photo again."],
    [
      "imagePath",
      { imagePath: "kesari-oven/pav.gif" },
      "Upload the photo again.",
    ],
  ] as const)("refuses a bad %s: %j", (field, input, message) => {
    expect(messageFor(input, field)).toContain(message);
  });

  it("takes ₹1,00,000 exactly", () => {
    expect(productSchema.parse({ ...valid, price: "100000" }).price).toBe(
      10000000,
    );
  });

  it("drops keys it doesn't know (a shop id, a stock count)", () => {
    const values = productSchema.parse({
      ...valid,
      shopId: "someone-else",
      pricePaise: 1,
    });
    expect(values).not.toHaveProperty("shopId");
    expect(values).not.toHaveProperty("pricePaise");
  });
});

import { describe, expect, it } from "vitest";
import {
  type CatalogueProduct,
  type Category,
  localize,
  localizedTextSchema,
  sortProducts,
} from "./catalogue";

describe("localize", () => {
  const text = { en: "Ladi pav", kn: "ಲಾದಿ ಪಾವ್" };

  it("picks the requested language", () => {
    expect(localize(text, "kn")).toBe("ಲಾದಿ ಪಾವ್");
  });

  it("falls back to English when a language is missing or empty", () => {
    expect(localize(text, "hi")).toBe("Ladi pav");
    expect(localize({ en: "Ladi pav", hi: "" }, "hi")).toBe("Ladi pav");
  });
});

describe("localizedTextSchema", () => {
  it("accepts text with English", () => {
    expect(localizedTextSchema.safeParse({ en: "Rusk" }).success).toBe(true);
  });

  it.each([{}, { kn: "ರಸ್ಕ್" }, { en: "" }, { en: 4 }, "Rusk", null])(
    "refuses %j",
    (value) => {
      expect(localizedTextSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("sortProducts", () => {
  const categories: Category[] = [
    { slug: "cakes", name: { en: "Cakes" }, sort: 2 },
    { slug: "breads", name: { en: "Breads" }, sort: 1 },
  ];
  const product = (slug: string, categorySlug: string | null) =>
    ({
      id: `id-${slug}`,
      slug,
      categorySlug,
      name: { en: slug },
      description: {},
      pricePaise: 1000,
      inStock: true,
      imagePath: null,
    }) satisfies CatalogueProduct;

  it("orders by the shop's category order, then by slug", () => {
    const sorted = sortProducts(
      [
        product("plum-cake", "cakes"),
        product("milk-bread", "breads"),
        product("brown-bread", "breads"),
      ],
      categories,
    );
    expect(sorted.map((p) => p.slug)).toEqual([
      "brown-bread",
      "milk-bread",
      "plum-cake",
    ]);
  });

  it("puts products without a known category last", () => {
    const sorted = sortProducts(
      [
        product("loose", null),
        product("gone", "deleted-category"),
        product("plum-cake", "cakes"),
      ],
      categories,
    );
    expect(sorted.map((p) => p.slug)).toEqual(["plum-cake", "gone", "loose"]);
  });

  it("doesn't change the list it was given", () => {
    const input = [product("b", "cakes"), product("a", "breads")];
    sortProducts(input, categories);
    expect(input.map((p) => p.slug)).toEqual(["b", "a"]);
  });
});

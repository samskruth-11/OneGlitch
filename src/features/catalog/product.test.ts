import { describe, expect, it } from "vitest";
import {
  type Catalogue,
  type CatalogueProduct,
  localizeOptional,
} from "./catalogue";
import { findProduct } from "./product";

const product = (
  slug: string,
  categorySlug: string | null,
  extra: Partial<CatalogueProduct> = {},
): CatalogueProduct => ({
  id: `id-${slug}`,
  slug,
  categorySlug,
  name: { en: slug },
  description: {},
  pricePaise: 4000,
  inStock: true,
  imagePath: null,
  ...extra,
});

// In shelf order, as getCatalogue returns it.
const catalogue: Catalogue = {
  categories: [
    { slug: "breads", name: { en: "Breads" }, sort: 1 },
    { slug: "cakes", name: { en: "Cakes" }, sort: 2 },
  ],
  products: [
    product("ladi-pav", "breads"),
    product("milk-bread", "breads"),
    product("fruit-bun", "breads", { inStock: false }),
    product("brown-bread", "breads"),
    product("black-forest", "cakes"),
    product("plum-cake", "cakes", { inStock: false }),
    product("cupcake", "cakes"),
    product("loose-item", null),
  ],
};

const slugs = (list: CatalogueProduct[]) => list.map((p) => p.slug);

describe("findProduct", () => {
  it("finds the product and its category", () => {
    const found = findProduct(catalogue, "black-forest");
    expect(found?.product.slug).toBe("black-forest");
    expect(found?.category?.slug).toBe("cakes");
  });

  it("returns null for a slug the shop doesn't have", () => {
    expect(findProduct(catalogue, "no-such-thing")).toBeNull();
  });

  it("gives no category to a product without one", () => {
    expect(findProduct(catalogue, "loose-item")?.category).toBeNull();
  });

  it("picks related products: in stock first, then same category, never itself", () => {
    // Breads in stock (ladi-pav, brown-bread), then other in-stock products
    // in shelf order; the sold-out fruit bun and plum cake come last.
    expect(slugs(findProduct(catalogue, "milk-bread")!.related)).toEqual([
      "ladi-pav",
      "brown-bread",
      "black-forest",
      "cupcake",
    ]);
    expect(slugs(findProduct(catalogue, "cupcake")!.related)).toEqual([
      "black-forest",
      "ladi-pav",
      "milk-bread",
      "brown-bread",
    ]);
  });

  it("fills up with sold-out products when there's nothing else", () => {
    expect(
      slugs(findProduct(catalogue, "cupcake", 10)!.related).slice(-2),
    ).toEqual(["plum-cake", "fruit-bun"]);
  });

  it("returns fewer related products in a small shop", () => {
    const tiny: Catalogue = {
      categories: [],
      products: [product("a", null), product("b", null)],
    };
    expect(slugs(findProduct(tiny, "a")!.related)).toEqual(["b"]);
  });
});

describe("localizeOptional", () => {
  it("uses the language, then English", () => {
    expect(localizeOptional({ en: "Soft pav", kn: "ಮೃದು" }, "kn")).toBe("ಮೃದು");
    expect(localizeOptional({ en: "Soft pav" }, "hi")).toBe("Soft pav");
  });

  it("returns null when there's no text, or only spaces", () => {
    expect(localizeOptional({}, "en")).toBeNull();
    expect(localizeOptional({ en: "  " }, "en")).toBeNull();
    expect(localizeOptional({ en: "", kn: " " }, "kn")).toBeNull();
  });
});

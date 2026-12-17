import { describe, expect, it } from "vitest";
import {
  describeCategories,
  SHOWCASE_PHOTOS,
  toShowcaseShops,
} from "./shop-showcase";

const row = {
  slug: "kesari-oven",
  name: "Kesari Oven",
  city: "Hubballi",
  categories: [
    { name: { en: "Cakes" }, sort: 2 },
    { name: { en: "Breads" }, sort: 1 },
  ],
  products: [
    {
      slug: "benne-biscuit-200g",
      name: { en: "Benne biscuit" },
      image_path: "kesari-oven/benne.avif",
    },
    {
      slug: "black-forest-500g",
      name: { en: "Black forest cake" },
      image_path: null,
    },
    {
      slug: "brown-bread-400g",
      name: { en: "Brown bread" },
      image_path: "kesari-oven/brown.avif",
    },
    {
      slug: "ladi-pav-6",
      name: { en: "Ladi pav" },
      image_path: "kesari-oven/pav.avif",
    },
    {
      slug: "milk-bread-400g",
      name: { en: "Milk bread" },
      image_path: "kesari-oven/milk.avif",
    },
  ],
};

describe("toShowcaseShops", () => {
  it("keeps the shop, its categories in the shop's order, and photos", () => {
    const [shop] = toShowcaseShops([row]);
    expect(shop).toMatchObject({
      slug: "kesari-oven",
      name: "Kesari Oven",
      city: "Hubballi",
      categories: [{ en: "Breads" }, { en: "Cakes" }],
    });
  });

  it("shows at most three photos, skipping products without one", () => {
    const [shop] = toShowcaseShops([row]);
    expect(SHOWCASE_PHOTOS).toBe(3);
    expect(shop?.photos.map((p) => p.slug)).toEqual([
      "benne-biscuit-200g",
      "brown-bread-400g",
      "ladi-pav-6",
    ]);
  });

  it("refuses a row that breaks the expected shape", () => {
    expect(() =>
      toShowcaseShops([{ ...row, categories: [{ name: {}, sort: 1 }] }]),
    ).toThrow();
  });

  it("refuses a shop slug that isn't a safe URL name", () => {
    expect(() => toShowcaseShops([{ ...row, slug: "../admin" }])).toThrow();
  });
});

describe("describeCategories", () => {
  it("lists the names with commas, no 'and'", () => {
    expect(describeCategories(["Breads", "Cakes", "Biscuits"], "en")).toBe(
      "Breads, Cakes, Biscuits",
    );
  });

  it("is empty for a shop without categories", () => {
    expect(describeCategories([], "en")).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import type { CatalogueProduct } from "./catalogue";
import {
  applyFilters,
  type Filters,
  filtersToQuery,
  MAX_QUERY_LENGTH,
  parseFilters,
} from "./filters";

/** Every filter off: what a URL without parameters means. */
const DEFAULT_FILTERS: Filters = {
  q: "",
  category: null,
  available: false,
  sort: "shelf",
};

describe("parseFilters", () => {
  it("reads every filter", () => {
    expect(
      parseFilters({
        q: "pav",
        category: "breads",
        available: "1",
        sort: "price-asc",
      }),
    ).toEqual({
      q: "pav",
      category: "breads",
      available: true,
      sort: "price-asc",
    });
  });

  it("gives the defaults for an empty URL", () => {
    expect(parseFilters({})).toEqual(DEFAULT_FILTERS);
  });

  it("tidies the search text: spaces collapsed, trimmed, length capped", () => {
    expect(parseFilters({ q: "  ladi   pav " }).q).toBe("ladi pav");
    expect(parseFilters({ q: "x".repeat(200) }).q).toHaveLength(
      MAX_QUERY_LENGTH,
    );
  });

  it("drops values it doesn't understand instead of failing", () => {
    expect(
      parseFilters({
        category: "Bad..Slug",
        available: "yes",
        sort: "cheapest",
      }),
    ).toEqual(DEFAULT_FILTERS);
  });

  it("takes the first of a repeated parameter", () => {
    expect(
      parseFilters({ q: ["pav", "bun"], sort: ["price-desc"] }),
    ).toMatchObject({
      q: "pav",
      sort: "price-desc",
    });
  });
});

describe("applyFilters", () => {
  const product = (
    slug: string,
    pricePaise: number,
    extra: Partial<CatalogueProduct> = {},
  ): CatalogueProduct => ({
    id: `id-${slug}`,
    slug,
    pricePaise,
    name: { en: slug.replaceAll("-", " ") },
    description: {},
    inStock: true,
    imagePath: null,
    categorySlug: "breads",
    ...extra,
  });
  // In shelf order, as getCatalogue returns them.
  const products = [
    product("ladi-pav", 4000),
    product("milk-bread", 4500),
    product("fruit-bun", 1500, { inStock: false }),
    product("plum-cake", 32000, { categorySlug: "cakes" }),
    product("cafe-cookie", 4000, {
      categorySlug: "biscuits",
      name: { en: "Café cookie", kn: "ಕುಕೀ" },
    }),
  ];
  const run = (filters: Partial<Filters>) =>
    applyFilters(products, { ...DEFAULT_FILTERS, ...filters }).map(
      (p) => p.slug,
    );

  it("keeps everything, in shelf order, with no filters", () => {
    expect(run({})).toEqual(products.map((p) => p.slug));
  });

  it("filters by category", () => {
    expect(run({ category: "cakes" })).toEqual(["plum-cake"]);
  });

  it("hides out-of-stock products when asked", () => {
    expect(run({ category: "breads", available: true })).toEqual([
      "ladi-pav",
      "milk-bread",
    ]);
  });

  it("searches every word, any case, ignoring accents", () => {
    expect(run({ q: "BREAD milk" })).toEqual(["milk-bread"]);
    expect(run({ q: "cafe" })).toEqual(["cafe-cookie"]);
  });

  it("searches names in every language", () => {
    expect(run({ q: "ಕುಕೀ" })).toEqual(["cafe-cookie"]);
  });

  it("keeps vowel signs in Indian scripts: they change the word", () => {
    const words = [
      product("kaam", 100, { name: { en: "Kaam", hi: "काम" } }),
      product("kam", 100, { name: { en: "Kam", hi: "कम" } }),
    ];
    const find = (q: string) =>
      applyFilters(words, { ...DEFAULT_FILTERS, q }).map((p) => p.slug);
    expect(find("कम")).toEqual(["kam"]);
    expect(find("काम")).toEqual(["kaam"]);
    // A vowel sign alone is still something typed, not an empty search.
    expect(find("ा")).toEqual(["kaam"]);
  });

  it("sorts by price, keeping shelf order for equal prices", () => {
    expect(run({ sort: "price-asc" })).toEqual([
      "fruit-bun",
      "ladi-pav",
      "cafe-cookie",
      "milk-bread",
      "plum-cake",
    ]);
    expect(run({ sort: "price-desc" })[0]).toBe("plum-cake");
  });

  it("combines filters", () => {
    expect(run({ q: "bun", available: true })).toEqual([]);
  });

  it("doesn't change the list it was given", () => {
    const before = products.map((p) => p.slug);
    run({ sort: "price-desc" });
    expect(products.map((p) => p.slug)).toEqual(before);
  });
});

describe("filtersToQuery", () => {
  it("leaves out defaults and uses a fixed key order", () => {
    expect(filtersToQuery(DEFAULT_FILTERS)).toBe("");
    expect(
      filtersToQuery({
        sort: "price-asc",
        available: true,
        category: "breads",
        q: "ladi pav",
      }),
    ).toBe("?q=ladi+pav&category=breads&available=1&sort=price-asc");
  });

  it("round-trips through parseFilters", () => {
    const filters: Filters = {
      q: "ladi pav & bun",
      category: "breads",
      available: true,
      sort: "price-desc",
    };
    const params = Object.fromEntries(
      new URLSearchParams(filtersToQuery(filters)),
    );
    expect(parseFilters(params)).toEqual(filters);
  });
});

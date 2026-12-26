import { describe, expect, it } from "vitest";
import type { CatalogueProduct } from "./catalogue";
import {
  activeFilterCount,
  EMPTY_SEARCH,
  isSearching,
  searchFromQuery,
  searchProducts,
  searchQuery,
  toFilters,
} from "./search";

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
  product("milk-bread", 4500, { inStock: false }),
  product("plum-cake", 32000, { categorySlug: "cakes" }),
  product("pav-cake", 9000, { categorySlug: "cakes" }),
];

describe("searchFromQuery", () => {
  it("reads a shared link's search", () => {
    expect(searchFromQuery("?q=pav&available=1&sort=price-asc")).toEqual({
      text: "pav",
      available: true,
      sort: "price-asc",
    });
  });

  it("gives the empty search for no query, and forgives bad values", () => {
    expect(searchFromQuery("")).toEqual(EMPTY_SEARCH);
    expect(searchFromQuery("?available=yes&sort=cheapest")).toEqual(
      EMPTY_SEARCH,
    );
  });

  it("takes the first of a repeated key", () => {
    expect(searchFromQuery("?q=pav&q=bun").text).toBe("pav");
  });

  it("ignores a category in the query: the page's path is the category", () => {
    expect(searchFromQuery("?category=cakes")).toEqual(EMPTY_SEARCH);
  });
});

describe("searchQuery and isSearching", () => {
  it("is empty with nothing on, so the shop's plain URL stays clean", () => {
    expect(searchQuery(EMPTY_SEARCH)).toBe("");
    expect(isSearching(EMPTY_SEARCH)).toBe(false);
  });

  it("treats spaces alone as no search", () => {
    expect(isSearching({ ...EMPTY_SEARCH, text: "   " })).toBe(false);
  });

  it("writes the tidy text and the filters, in a fixed order", () => {
    expect(
      searchQuery({
        text: "  ladi   pav ",
        available: true,
        sort: "price-desc",
      }),
    ).toBe("?q=ladi+pav&available=1&sort=price-desc");
  });

  it("round-trips through the address bar", () => {
    const state = {
      text: "plum cake",
      available: true,
      sort: "price-asc" as const,
    };
    expect(searchFromQuery(searchQuery(state))).toEqual(state);
  });
});

describe("activeFilterCount", () => {
  it("counts the filters, not the text", () => {
    expect(activeFilterCount({ ...EMPTY_SEARCH, text: "pav" })).toBe(0);
    expect(activeFilterCount({ ...EMPTY_SEARCH, available: true })).toBe(1);
    expect(
      activeFilterCount({ text: "", available: true, sort: "price-asc" }),
    ).toBe(2);
  });
});

describe("toFilters", () => {
  it("adds the page's category", () => {
    expect(toFilters({ ...EMPTY_SEARCH, text: "pav" }, "breads")).toEqual({
      q: "pav",
      category: "breads",
      available: false,
      sort: "shelf",
    });
  });
});

describe("searchProducts", () => {
  const run = (state: Partial<typeof EMPTY_SEARCH>, category: string | null) =>
    searchProducts(products, { ...EMPTY_SEARCH, ...state }, category).map(
      (p) => p.slug,
    );

  it("searches the whole shop on the shop page", () => {
    expect(run({ text: "pav" }, null)).toEqual(["ladi-pav", "pav-cake"]);
  });

  it("searches only the page's category on a category page", () => {
    expect(run({ text: "pav" }, "cakes")).toEqual(["pav-cake"]);
  });

  it("applies in stock and sort", () => {
    expect(run({ available: true, sort: "price-desc" }, "breads")).toEqual([
      "ladi-pav",
    ]);
    expect(run({ sort: "price-asc" }, null)).toEqual([
      "ladi-pav",
      "milk-bread",
      "pav-cake",
      "plum-cake",
    ]);
  });

  it("finds nothing for a word no product has", () => {
    expect(run({ text: "zzzz" }, null)).toEqual([]);
  });
});

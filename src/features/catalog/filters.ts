// Search and filters for a shop's products, kept in the URL
// (/store/<shop>/search?q=pav&category=breads&available=1&sort=price-asc), so
// a filtered page can be shared, bookmarked and reloaded.
//
// Pure functions:
//   parseFilters    URL search params → filters. Forgiving: a value we don't
//                   understand is dropped (the default applies), never an
//                   error, because URLs get mistyped and edited by hand.
//   applyFilters    filters → the matching products, in the chosen order.
//   filtersToQuery  filters → a query string with defaults left out, keys in
//                   a fixed order, so one result has one URL.
import { slugSchema } from "./slug";
import type { CatalogueProduct, LocalizedText } from "./catalogue";

export const SORTS = ["shelf", "price-asc", "price-desc"] as const;
export type Sort = (typeof SORTS)[number];
export const MAX_QUERY_LENGTH = 60;

export type Filters = {
  /** Search text, trimmed; "" for none. */
  q: string;
  /** A category slug, or null for all categories. */
  category: string | null;
  /** In-stock products only. */
  available: boolean;
  sort: Sort;
};

type SearchParams = Record<string, string | string[] | undefined>;

/** The first value of a repeated parameter (?q=a&q=b → "a"). */
function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseFilters(params: SearchParams): Filters {
  const q = (first(params.q) ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
  const category = slugSchema.safeParse(first(params.category));
  const sort = first(params.sort);
  return {
    q,
    category: category.success ? category.data : null,
    available: first(params.available) === "1",
    sort: SORTS.includes(sort as Sort) ? (sort as Sort) : "shelf",
  };
}

/**
 * Lower case, Latin accents removed, so "Pav" matches "pav" and "Café"
 * "cafe". Only the Latin combining accents (U+0300–U+036F) go: in Indian
 * scripts the marks are vowel signs and viramas, part of the word ("कम" is
 * not "काम"), so they stay.
 */
function normalize(text: string): string {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** True if every word of the query appears in the name, in any language. */
function matches(name: LocalizedText, q: string): boolean {
  const haystack = normalize(Object.values(name).join(" "));
  return normalize(q)
    .split(" ")
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/** What filtering reads of a product: the browser gets only this much. */
export type FilterableProduct = Pick<
  CatalogueProduct,
  "slug" | "name" | "pricePaise" | "inStock" | "categorySlug"
>;

/**
 * The products that pass every filter. `products` must already be in shelf
 * order (getCatalogue returns them so); price sorts are stable, so equal
 * prices keep that order.
 */
export function applyFilters<P extends FilterableProduct>(
  products: readonly P[],
  filters: Filters,
): P[] {
  const kept = products.filter(
    (p) =>
      (filters.category === null || p.categorySlug === filters.category) &&
      (!filters.available || p.inStock) &&
      (filters.q === "" || matches(p.name, filters.q)),
  );
  if (filters.sort === "price-asc") {
    kept.sort((a, b) => a.pricePaise - b.pricePaise);
  } else if (filters.sort === "price-desc") {
    kept.sort((a, b) => b.pricePaise - a.pricePaise);
  }
  return kept;
}

/** "?q=pav&available=1", or "" when every filter is at its default. */
export function filtersToQuery(filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.category) params.set("category", filters.category);
  if (filters.available) params.set("available", "1");
  if (filters.sort !== "shelf") params.set("sort", filters.sort);
  const query = params.toString();
  return query ? `?${query}` : "";
}

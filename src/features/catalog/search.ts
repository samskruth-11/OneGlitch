// Search on a shop's own pages, within the same page (14 Dec 2026).
// The shop page and each category page are
// static HTML with every product already in them, so the search runs in the
// browser over those products: no new page, no server round trip, no wait.
//
// These pure functions are the rules; ShopSearch (components/shop-search.tsx)
// holds the state and draws it. They reuse the URL format of ./filters.ts
// (?q=pav&available=1&sort=price-asc), so a search is still a link that can
// be shared and reloaded, and old search-page links keep their meaning.
//
// The category is never in the query here: it's the page's path
// (/store/<shop>/c/<category>), chosen with the category row.
import type { CatalogueProduct } from "./catalogue";
import {
  applyFilters,
  type FilterableProduct,
  type Filters,
  filtersToQuery,
  parseFilters,
  type Sort,
} from "./filters";

/** What the search controls hold. `text` is exactly as typed. */
export type SearchState = {
  text: string;
  available: boolean;
  sort: Sort;
};

export const EMPTY_SEARCH: SearchState = {
  text: "",
  available: false,
  sort: "shelf",
};

/** A page's query string (`location.search`) → the controls' state. */
export function searchFromQuery(query: string): SearchState {
  const params: Record<string, string> = {};
  // The first value wins for a repeated key, as in parseFilters.
  for (const [key, value] of new URLSearchParams(query)) {
    params[key] ??= value;
  }
  const filters = parseFilters(params);
  return { text: filters.q, available: filters.available, sort: filters.sort };
}

/**
 * The filters this state stands for, on a page showing `category` (null:
 * the whole shop). The text is tidied (spaces, length) as parseFilters does,
 * so "pav " and "pav" are the same search.
 */
export function toFilters(
  state: SearchState,
  category: string | null,
): Filters {
  return {
    q: parseFilters({ q: state.text }).q,
    category,
    available: state.available,
    sort: state.sort,
  };
}

/** The query string for the address bar: "" when nothing is on. */
export function searchQuery(state: SearchState): string {
  return filtersToQuery(toFilters(state, null));
}

/** True when the page shows results instead of its usual shelves. */
export function isSearching(state: SearchState): boolean {
  return searchQuery(state) !== "";
}

/** How many filters (not the text) are on: the count on the Filters button. */
export function activeFilterCount(state: SearchState): number {
  return Number(state.available) + Number(state.sort !== "shelf");
}

/** The products that match, in the chosen order. */
export function searchProducts<P extends FilterableProduct>(
  products: readonly P[],
  state: SearchState,
  category: string | null,
): P[] {
  return applyFilters(products, toFilters(state, category));
}

/** Only what searching reads, so the page sends the browser no more. */
export function toFilterable({
  slug,
  name,
  pricePaise,
  inStock,
  categorySlug,
}: CatalogueProduct): FilterableProduct {
  return { slug, name, pricePaise, inStock, categorySlug };
}

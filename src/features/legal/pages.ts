// The legal pages (DECISIONS 2026-12-13 "Legal pages"): one list for the
// footer's links, the routes, each page's side list and the sitemap, so a
// page can't be added in one place and forgotten in another.
export const LEGAL_PAGES = ["privacy", "terms", "refunds", "delivery"] as const;

export type LegalPage = (typeof LEGAL_PAGES)[number];

/** Each page lives at the top level: /privacy, /terms, /refunds, /delivery. */
export function legalPath(page: LegalPage): string {
  return `/${page}`;
}

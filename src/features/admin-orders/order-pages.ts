// The orders board's pages of 10, as plain functions (tested in
// order-pages.test.ts). The page number lives in the URL (?page=3), so
// Back, refresh and a shared link all land on the same page; everything
// here turns that number and the order count into what the board shows.
//
// Paging is by offset (page 3 = skip 20, take 10) with an exact count:
// the owner sees page numbers and "Showing 21–30 of 10,003", and can jump
// to any page. Keyset paging (the cursor Step 39 used) is cheaper for deep
// pages but can only step forwards and backwards, never jump, and has no
// total. Measured on live with 10,003 orders: page 3 in 14 ms, the last
// page (skip 9,990) in 78 ms, the count in 72 ms (DECISIONS 2026-12-14).
import { z } from "zod";

/** Orders on one page of the board. */
export const PAGE_SIZE = 10;

/** The URL's search parameter holding the page number. */
export const PAGE_PARAM = "page";

/**
 * `?page=` as Zod checks it (input is checked at the server boundary):
 * digits only, no leading zero, at most 9 of them. Written as a pattern,
 * not `z.coerce.number()`, which would also take " 3", "03", "1e3" and
 * "2.0" and turn them into pages.
 */
const pageParam = z
  .string()
  .regex(/^[1-9][0-9]{0,8}$/)
  .transform(Number);

/**
 * The page asked for in the URL: a whole number from 1. Anything else
 * (missing, "abc", "0", "-2", "2.5", " 3") is page 1, so a mangled link
 * still opens the board instead of an error.
 */
export function parsePage(value: string | string[] | null | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = pageParam.safeParse(raw);
  return page.success ? page.data : 1;
}

/** How many pages `total` orders fill; at least 1 (an empty first page). */
export function pageCount(total: number) {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

/**
 * The rows of `page` as the database's `range(from, to)` wants them:
 * 0-based and inclusive. Page 3 → rows 20 to 29.
 */
export function pageRows(page: number) {
  const from = (page - 1) * PAGE_SIZE;
  return { from, to: from + PAGE_SIZE - 1 };
}

/**
 * "Showing 21–30 of N": the 1-based numbers of the first and last order on
 * the page. A short last page ends at the total; a page past the end (or
 * an empty board) shows nothing, so `null`.
 */
export function showingRange(page: number, total: number) {
  const first = (page - 1) * PAGE_SIZE + 1;
  if (total < first) return null;
  return { first, last: Math.min(page * PAGE_SIZE, total) };
}

export type PageItem = number | "gap";

/**
 * The page numbers to show, with gaps: always the first and last page, the
 * current one and `around` on each side: 1 … 5 [6] 7 … 1001. A gap
 * that would hide a single page shows that page instead (1 2 3, never
 * 1 … 3), so every gap hides at least two.
 */
export function pageItems(current: number, count: number, around = 1) {
  const shown = new Set([1, count]);
  for (let p = current - around; p <= current + around; p++) {
    if (p >= 1 && p <= count) shown.add(p);
  }
  const pages = [...shown].sort((a, b) => a - b);
  const items: PageItem[] = [];
  pages.forEach((p, i) => {
    const previous = pages[i - 1];
    if (previous !== undefined && p - previous === 2) items.push(p - 1);
    else if (previous !== undefined && p - previous > 2) items.push("gap");
    items.push(p);
  });
  return items;
}

/**
 * Which orders a page counts from, so a new order doesn't shuffle pages
 * 2 onwards under the owner. Offset pages shift by one with every new
 * order on top (page 3's first row would slide to page 4), so:
 *   - page 1 is live: the newest orders, new ones arrive on top (`null`);
 *   - leaving page 1 for another page pins the list at the newest order
 *     page 1 showed: the next pages hold orders placed at or before it,
 *     exactly what follows what the owner just saw;
 *   - moving between later pages keeps the pin;
 *   - opening a later page directly (a link, a refresh) has no page 1 to
 *     pin to: the server's time of that first read (`openedAt`) is used.
 * Orders placed after the pin are counted instead ("2 new orders").
 */
export function anchorFor(
  to: number,
  from: { page: number; asOf: string | null; newestOnPage: string | null },
  openedAt: string,
): string | null {
  if (to <= 1) return null;
  if (from.page > 1) return from.asOf ?? openedAt;
  return from.newestOnPage ?? openedAt;
}

/** The URL's search string for `page`; page 1 has none (a clean URL). */
export function pageSearch(page: number, search = "") {
  const params = new URLSearchParams(search);
  if (page <= 1) params.delete(PAGE_PARAM);
  else params.set(PAGE_PARAM, String(page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

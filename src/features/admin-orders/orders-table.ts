// The orders table's small decisions, as plain functions (tested in
// orders-table.test.ts); the component is components/orders-table.tsx.
//
// The table shows one page of 10 out of thousands, so a screen reader is
// told where the page sits in the whole list: `aria-rowcount` is every
// order plus the header row, and each row's `aria-rowindex` counts from
// the page's first order ("row 23 of 10,004" on page 3).
import { site } from "@/config/site";

/** `aria-rowcount`: every order up to the pin, plus the header row. */
export function ariaRowCount(total: number): number {
  return total + 1;
}

/**
 * `aria-rowindex` of the order at `index` on its page: 1-based over the
 * whole list, and the header row is 1. Page 3's first order is row 22.
 */
export function ariaRowIndex(firstOnPage: number, index: number): number {
  return firstOnPage + index + 2;
}

/**
 * When an order was placed, in IST and Indian style, as the table shows it:
 * "13 Dec, 5:53 am" this year, "31 Dec 2025, 3:00 pm" before, since a
 * shop's history spans years and "31 Dec" alone could be either.
 */
export function placedTime(value: string, locale: string, now = new Date()) {
  const zone = { timeZone: site.timeZone };
  const year = (d: Date) =>
    new Intl.DateTimeFormat("en-IN", { ...zone, year: "numeric" }).format(d);
  const placed = new Date(value);
  return new Intl.DateTimeFormat(`${locale}-IN`, {
    ...zone,
    day: "numeric",
    month: "short",
    ...(year(placed) !== year(now) && { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(placed);
}

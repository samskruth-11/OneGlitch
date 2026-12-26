// The orders board's pages by paid time, as plain functions (tested in
// board-cursor.test.ts). board-read.ts reads with them; the board shows
// what they work out.
//
// Paid orders are listed newest paid first: `paid_at desc, id desc`. The id
// breaks ties between orders paid in the same instant, so the order is total
// and stable. A page is "the 10 orders just after this one" (keyset paging),
// not "skip 20, take 10" (offset paging):
//   - page 1 has no cursor: the newest 10, kept live;
//   - Next: `?before=<paid time>_<id>` of the page's last order, the 10
//     paid just before it;
//   - Previous: `?after=<paid time>_<id>` of the page's first order, the 10
//     paid just after it (read upwards, then turned round).
// Why keyset: a page's rows cost the same at any depth (the database starts
// at the cursor in the index `orders_shop_id_paid_at_id_idx` and reads 10
// entries), and new orders arriving on top never shift a later page,
// because it is anchored to an order, not to a row number. The cost: no
// jump to "page 400". Where the page sits ("Showing 21–30 of 10,003") is
// still known, from two counts (firstPosition below); those do grow with
// the orders they count (board-read.ts has the measured cost).
import { z } from "zod";

/** Orders on one page of the board. */
export const PAGE_SIZE = 10;

/** The URL's search parameters holding the cursor. */
export const BEFORE_PARAM = "before";
export const AFTER_PARAM = "after";
/** The offset pages' old parameter, dropped from links (it means nothing now). */
const OLD_PAGE_PARAM = "page";

/** Where a page starts: just before or just after one paid order. */
export type BoardCursor = {
  dir: "before" | "after";
  /** The order's paid time, exactly as the database returned it. */
  paidAt: string;
  id: string;
};

// The cursor crosses the URL, so it is checked like any input: an ISO time
// with an offset (what PostgREST returns for a timestamptz) and a uuid.
// Only digits, letters T and Z, and "-:.+" get through, so the time can be
// quoted safely into a PostgREST filter (keysetFilter below).
const paidAtSchema = z.iso.datetime({ offset: true });
const idSchema = z.uuid();
const SEPARATOR = "_";

function parseOne(dir: BoardCursor["dir"], value: unknown): BoardCursor | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string" || raw.length > 80) return null;
  const at = raw.lastIndexOf(SEPARATOR);
  if (at < 0) return null;
  const paidAt = paidAtSchema.safeParse(raw.slice(0, at));
  const id = idSchema.safeParse(raw.slice(at + 1));
  return paidAt.success && id.success
    ? { dir, paidAt: paidAt.data, id: id.data }
    : null;
}

/**
 * The cursor in the URL, or null (page 1). Anything malformed is page 1 too,
 * so a mangled link still opens the board instead of an error. With both
 * parameters (a hand-edited link), `before` wins.
 */
export function parseCursor(
  before: string | string[] | null | undefined,
  after: string | string[] | null | undefined,
): BoardCursor | null {
  return parseOne("before", before) ?? parseOne("after", after);
}

/** The URL's search string for `cursor`; page 1 has none (a clean URL). */
export function cursorSearch(cursor: BoardCursor | null, search = "") {
  const params = new URLSearchParams(search);
  params.delete(BEFORE_PARAM);
  params.delete(AFTER_PARAM);
  params.delete(OLD_PAGE_PARAM);
  if (cursor) {
    params.set(
      cursor.dir === "before" ? BEFORE_PARAM : AFTER_PARAM,
      `${cursor.paidAt}${SEPARATOR}${cursor.id}`,
    );
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** A cache key for the page a cursor names. */
export function cursorKey(cursor: BoardCursor | null) {
  return cursor ? `${cursor.dir}:${cursor.paidAt}:${cursor.id}` : "newest";
}

type Paid = { id: string; paidAt: string | null };

/** Next: the orders paid just before the page's last one. */
export function olderCursor(orders: readonly Paid[]): BoardCursor | null {
  const last = orders.at(-1);
  return last?.paidAt
    ? { dir: "before", paidAt: last.paidAt, id: last.id }
    : null;
}

/** Previous: the orders paid just after the page's first one. */
export function newerCursor(orders: readonly Paid[]): BoardCursor | null {
  const first = orders[0];
  return first?.paidAt
    ? { dir: "after", paidAt: first.paidAt, id: first.id }
    : null;
}

/**
 * The PostgREST filter for "past the cursor", in the read's direction:
 * before → (paid_at, id) < (t, id); after → (paid_at, id) > (t, id).
 * Written as a plain bound on paid_at (`bound`, so the database can start
 * the index scan at the cursor instead of reading every newer row) plus an
 * `or` that settles ties at that exact time by id. Together:
 * paid_at <= t and (paid_at < t or id < id_c), which is the row comparison.
 */
export function keysetFilter(cursor: BoardCursor) {
  const op = cursor.dir === "before" ? "lt" : "gt";
  return {
    bound: {
      op: cursor.dir === "before" ? "lte" : "gte",
      value: cursor.paidAt,
    },
    or: `paid_at.${op}."${cursor.paidAt}",id.${op}.${cursor.id}`,
  } as const;
}

export type PageCounts = {
  /** Paid orders of the shop. */
  total: number;
  /**
   * Paid orders past the cursor in the read's direction (older for
   * `before`, newer for `after`); `total` again on page 1.
   */
  beyond: number;
  /** Orders on this page. */
  rows: number;
};

/**
 * The 1-based place of the page's first order among all paid orders, newest
 * first. Before a cursor: every order not older than the cursor's comes
 * first. After one: the page is the `rows` closest to the cursor among
 * `beyond` newer orders. The counts are separate reads, so an order landing
 * between them can make them disagree by one: kept within 1..total.
 */
export function firstPosition(
  cursor: BoardCursor | null,
  { total, beyond, rows }: PageCounts,
) {
  const first = !cursor
    ? 1
    : cursor.dir === "before"
      ? total - beyond + 1
      : beyond - rows + 1;
  return Math.min(Math.max(first, 1), Math.max(total, 1));
}

/** "Showing 21–30 of N", or null when the page has no orders. */
export function showingRange(first: number, rows: number, total: number) {
  if (rows === 0 || total === 0) return null;
  return { first, last: Math.min(first + rows - 1, total) };
}

/** Is there a page newer (Previous) or older (Next) than this one? */
export function pageEdges(
  cursor: BoardCursor | null,
  { beyond, rows }: Pick<PageCounts, "beyond" | "rows">,
) {
  if (!cursor) return { hasNewer: false, hasOlder: beyond > rows };
  return cursor.dir === "before"
    ? { hasNewer: true, hasOlder: beyond > rows }
    : { hasNewer: beyond > rows, hasOlder: true };
}

/** Where a link goes: a cursor, or `null` for page 1 (the newest). */
export type PageTarget = { to: BoardCursor | null };

/**
 * Previous and Next for a page on screen, or null at either end. Previous
 * from a page that starts within the first 11 orders is page 1 itself (the
 * live one, already cached), not "the 10 after this order", which would
 * be the same orders read again under another name.
 */
export function pageTargets(page: {
  orders: readonly Paid[];
  first: number;
  hasNewer: boolean;
  hasOlder: boolean;
}): { newer: PageTarget | null; older: PageTarget | null } {
  const older = page.hasOlder ? olderCursor(page.orders) : null;
  const newer = page.first <= PAGE_SIZE + 1 ? null : newerCursor(page.orders);
  return {
    newer: page.hasNewer ? { to: newer } : null,
    older: older ? { to: older } : null,
  };
}

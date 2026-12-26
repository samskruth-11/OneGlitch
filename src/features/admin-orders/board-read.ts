// One page of the orders board, newest paid first, read as the signed-in
// owner (RLS limits the rows to their shops; orders-api.ts has why there is
// no route in between). The paging rules are in board-cursor.ts.
//
// "Paid" is `orders.paid_at is not null`: the order's copy of its payment's
// capture time, set once by a trigger and never changed. Every query below
// says so in those words, because the index the reads use,
// `orders_shop_id_paid_at_id_idx (shop_id, paid_at desc, id desc) where
// paid_at is not null`, only applies to a query that repeats its condition.
//
// The read, in order (the requests in parallel):
//   1. The page: 10 orders past the cursor, in `paid_at, id` order (downwards
//      for page 1 and Next, upwards for Previous, then turned round), with
//      `count: "exact"`: how many orders lie past the cursor in that
//      direction (on page 1, all of them: the total).
//   2. On a page with a cursor: the shop's total of paid orders, for
//      "Showing 21–30 of N".
//   3. The shop's refunded paid orders. Total minus refunded is the count
//      the board compares over time for "N new orders" (use-shop-orders.ts):
//      orders that arrived, whatever their paid time, and weren't refunded
//      at once.
//   4. On page 1 only: the shop's paid orders still "New" (delivery
//      'placed'), longest waiting first, at most 16. The board lists the
//      ones the page doesn't show (waiting-orders.ts), so page 1 shows
//      every new order wherever it sorts. Read from the deliveries side,
//      where the partial index `deliveries_placed_idx` holds only the
//      'placed' rows: 0.3 ms measured, whatever the shop's history.
// Cost: the 10 rows cost the same at any depth (the scan starts at the
// cursor). The paid counts don't: each reads the index entries it counts,
// from the index alone (no other table is joined into them; every order has
// its delivery, written in the same call that creates the order). Measured
// on 10,007 paid orders as the owner: the total 3.6 ms, a count 5,000 deep
// 2.2 ms. The refunded count starts from the partial index on refunded
// payments (a few rows): 1.1 ms. Each live refresh pays them again: fine at
// a shop's size; a much larger history would want counts kept per shop.
// What can go wrong: a signed-out read throws SessionEnded (the board puts
// the orders away); any other failure throws with the code only (rows carry
// customers' names and phones). The requests are not one snapshot: an
// order paid between them can put a number out by one for one refresh
// (the position is kept in range).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { type AdminOrder, toAdminOrder, toWaitingOrder } from "./admin-order";
import {
  type BoardCursor,
  PAGE_SIZE,
  firstPosition,
  keysetFilter,
  pageEdges,
} from "./board-cursor";
import { SessionEnded, signedOut, stoppable } from "./orders-api";
import { WAITING_READ } from "./waiting-orders";

type Client = SupabaseClient<Database>;

// Only what the board shows. Not the customer's email: it's for the receipt
// (sent by the webhook), and the column's grant is dropped for members.
// The embeds are not `!inner`, so they add nothing to the page's own count
// (it stays a count of orders, answered by the index). Every order has its
// delivery (written with the order); one without would fail the row's check
// loudly rather than vanish. `payments`: only why it was refunded, if it
// was (members may read refund_reason).
const ORDER_COLUMNS = `
  id, created_at, paid_at, customer_name, customer_phone, total_paise,
  deliveries(status, address, updated_at),
  payments(refund_reason),
  order_items(product_name, qty, unit_price_paise)
`;

// The same columns from the deliveries side, for the orders still "New".
// `!inner`: a delivery whose order isn't paid is left out (the filter on
// orders.paid_at below), and those are most of what the index holds.
const WAITING_COLUMNS = `
  status, address, updated_at,
  orders!inner(
    id, created_at, paid_at, customer_name, customer_phone, total_paise,
    payments(refund_reason),
    order_items(product_name, qty, unit_price_paise)
  )
`;

export type PaidPage = {
  orders: AdminOrder[];
  /**
   * On page 1: the shop's paid orders still "New", longest waiting first
   * (at most WAITING_READ), wherever they sort: waiting-orders.ts. Empty
   * on later pages, which don't read them.
   */
  waiting: AdminOrder[];
  /** The shop's paid orders. */
  total: number;
  /** Of those, how many were refunded (cancelled, or a replaced checkout). */
  refunded: number;
  /** The 1-based place of the page's first order, newest paid first. */
  first: number;
  /** Is there a page of orders paid after this one (Previous)? */
  hasNewer: boolean;
  /** Is there a page of orders paid before this one (Next)? */
  hasOlder: boolean;
  /**
   * A Previous page that reached the newest orders: there aren't 10 newer
   * than its cursor any more (or exactly 10), so it is page 1, which is the
   * live one. The board shows page 1 instead.
   */
  atTop: boolean;
};

/** A side read's answer, or its failure held until the rows' answer is read. */
const held = <T>(read: Promise<T>) =>
  read.then(
    (value) => ({ value }),
    (failed: unknown) => ({ failed }),
  );

export async function fetchPaidPage(
  supabase: Client,
  shopId: string,
  cursor: BoardCursor | null,
  /** TanStack Query's: the request stops when the read is dropped. */
  signal?: AbortSignal,
): Promise<PaidPage> {
  const upwards = cursor?.dir === "after";
  let rows = supabase
    .from("orders")
    .select(ORDER_COLUMNS, { count: "exact" })
    .eq("shop_id", shopId)
    .not("paid_at", "is", null);
  if (cursor) {
    const { bound, or } = keysetFilter(cursor);
    rows =
      bound.op === "lte"
        ? rows.lte("paid_at", bound.value)
        : rows.gte("paid_at", bound.value);
    rows = rows.or(or);
  }
  // The side reads' failures are held, not thrown at once: a signed-out
  // request fails them all, and the rows' answer is the one whose code is
  // checked against the session (a count is a HEAD request, with no body).
  const [read, counted, refunded, waiting] = await Promise.all([
    stoppable(
      rows
        .order("paid_at", { ascending: upwards })
        .order("id", { ascending: upwards })
        .limit(PAGE_SIZE),
      signal,
    ),
    cursor ? held(countPaid(supabase, shopId, signal)) : null,
    held(countRefunded(supabase, shopId, signal)),
    cursor ? null : held(readWaiting(supabase, shopId, signal)),
  ]);

  if (read.error) {
    if (await signedOut(supabase, read.error.code)) throw new SessionEnded();
    throw new Error(`orders read failed (${read.error.code})`);
  }
  if (counted && "failed" in counted) throw counted.failed;
  if ("failed" in refunded) throw refunded.failed;
  // A page without it would look complete while an order waits unseen.
  if (waiting && "failed" in waiting) throw waiting.failed;

  const orders = read.data.map(toAdminOrder);
  if (upwards) orders.reverse();
  const beyond = read.count ?? 0;
  const total = counted ? counted.value : beyond;
  const counts = { total, beyond, rows: orders.length };
  return {
    orders,
    waiting: waiting ? waiting.value : [],
    total,
    refunded: refunded.value,
    first: firstPosition(cursor, counts),
    ...pageEdges(cursor, counts),
    atTop: upwards && beyond <= PAGE_SIZE,
  };
}

/**
 * The shop's paid orders whose delivery is still 'placed', longest waiting
 * first. A 'placed' delivery has never been moved, so its `updated_at` is
 * when the order was placed. Read from the deliveries side so the scan
 * starts in `deliveries_placed_idx` (only 'placed' rows, in this order)
 * and stops at the limit; the query repeats the index's condition, which
 * a partial index needs.
 */
async function readWaiting(
  supabase: Client,
  shopId: string,
  signal?: AbortSignal,
) {
  const query = supabase
    .from("deliveries")
    .select(WAITING_COLUMNS)
    .eq("shop_id", shopId)
    .eq("status", "placed")
    .not("orders.paid_at", "is", null)
    .order("updated_at", { ascending: true })
    .order("order_id", { ascending: true })
    .limit(WAITING_READ);
  const { data, error } = await stoppable(query, signal);
  if (error) throw new Error(`waiting orders read failed (${error.code})`);
  return data.map(toWaitingOrder);
}

/** The shop's paid orders, counted the way the page's rows are chosen. */
async function countPaid(
  supabase: Client,
  shopId: string,
  signal?: AbortSignal,
) {
  const query = supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("shop_id", shopId)
    .not("paid_at", "is", null);
  const { count, error } = await stoppable(query, signal);
  if (error) throw new Error(`orders count failed (${error.code})`);
  return count ?? 0;
}

/**
 * The shop's paid orders whose payment was refunded. Counted from the
 * payments side, so the partial index `payments_refunded_order_id_idx`
 * (refunded payments only) is where the count starts.
 */
async function countRefunded(
  supabase: Client,
  shopId: string,
  signal?: AbortSignal,
) {
  const query = supabase
    .from("payments")
    .select("order_id, orders!inner(shop_id)", { count: "exact", head: true })
    .not("refund_reason", "is", null)
    .eq("orders.shop_id", shopId)
    .not("orders.paid_at", "is", null);
  const { count, error } = await stoppable(query, signal);
  if (error) throw new Error(`refunds count failed (${error.code})`);
  return count ?? 0;
}

// The orders board's two database calls, made as the signed-in owner: in
// the browser (DECISIONS 2026-12-12, "Orders board talks to the database
// directly"), and the first page on the server with the session client,
// so the board arrives filled. No route in between on purpose: the
// database is the boundary. RLS limits the rows to the owner's shops,
// column grants limit what they can read and change, and a trigger limits
// the moves (migration 20261212110000_member_orders). The pure parts are in
// admin-order.ts, with their tests.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  type AdminOrder,
  type MoveRefusal,
  moveRefusal,
  toAdminOrder,
} from "./admin-order";
import type { DeliveryStatus } from "./delivery-path";
import { pageRows } from "./order-pages";

type Client = SupabaseClient<Database>;

// Only paid orders: a checkout that never paid isn't an order to pack.
// !inner turns the embedded filter into a filter on the orders themselves.
// Only what the board shows. Not the customer's email: it's for the receipt
// (sent by the webhook), the board never showed it, and the privacy page
// tells shoppers the shop sees their name, number, address and order (the
// column's grant is dropped too, DECISIONS 2026-12-15).
const ORDER_COLUMNS = `
  id, created_at, customer_name, customer_phone, total_paise,
  deliveries!inner(status, address, updated_at),
  payments!inner(paid_at),
  order_items(product_name, qty, unit_price_paise)
`;

/** Which page of the board, and the pin of pages 2 onwards (anchorFor). */
export type PageRequest = { page: number; asOf: string | null };

export type BoardPage = {
  orders: AdminOrder[];
  /** Paid orders up to the pin (all of them on page 1). */
  total: number;
  /** Paid orders placed after the pin: 0 on page 1. */
  newer: number;
};

/**
 * One page of 10 of a shop's paid orders, newest first, with the count for
 * "Showing 21–30 of N" (order-pages.ts). Offset paging: one request for
 * the rows and the exact count together; on a pinned page (2 onwards) a
 * second, in parallel, counts the orders placed since. A page past the end
 * is an empty page, not an error (PostgREST answers 416 there).
 */
export async function fetchBoardPage(
  supabase: Client,
  shopId: string,
  { page, asOf }: PageRequest,
  /**
   * TanStack Query's, aborted when it drops this read (a newer ping, a move
   * starting): the request stops instead of running on unseen.
   */
  signal?: AbortSignal,
): Promise<BoardPage> {
  const { from, to } = pageRows(page);
  let rows = supabase
    .from("orders")
    .select(ORDER_COLUMNS, { count: "exact" })
    .eq("shop_id", shopId)
    .eq("payments.status", "paid");
  if (asOf) rows = rows.lte("created_at", asOf);
  // The count's failure is held, not thrown at once: a signed-out request
  // fails both reads, and only the rows' answer carries a code (the count is
  // a HEAD request, with no body). Thrown first, it hid the session's end on
  // every pinned page (found in a code review, 15 Dec 2026).
  const [read, counted] = await Promise.all([
    stoppable(
      rows
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
      signal,
    ),
    asOf
      ? countPaid(supabase, shopId, { after: asOf }, signal).then(
          (newer) => ({ newer }),
          (failed: unknown) => ({ failed }),
        )
      : { newer: 0 },
  ]);

  if (
    read.error &&
    read.error.code !== "PGRST103" &&
    (await signedOut(supabase, read.error.code))
  )
    throw new SessionEnded();
  if ("failed" in counted) throw counted.failed;
  const { newer } = counted;

  // PGRST103: the range starts past the last row, and no count came with
  // it. Counted again, under the same pin, so "Go to page N" lands.
  if (read.error?.code === "PGRST103") {
    return {
      orders: [],
      total: await countPaid(supabase, shopId, { upTo: asOf }, signal),
      newer,
    };
  }
  // The code only: rows carry customers' names and phones.
  if (read.error) throw new Error(`orders read failed (${read.error.code})`);
  return {
    orders: read.data.map(toAdminOrder),
    total: read.count ?? 0,
    newer,
  };
}

/**
 * Paid orders of the shop: all of them, those up to a pin (`upTo`, the
 * total of a pinned list), or those placed after it (`after`).
 */
async function countPaid(
  supabase: Client,
  shopId: string,
  { upTo, after }: { upTo?: string | null; after?: string } = {},
  signal?: AbortSignal,
) {
  let query = supabase
    .from("orders")
    .select("id, deliveries!inner(order_id), payments!inner(status)", {
      count: "exact",
      head: true,
    })
    .eq("shop_id", shopId)
    .eq("payments.status", "paid");
  if (upTo) query = query.lte("created_at", upTo);
  if (after) query = query.gt("created_at", after);
  const { count, error } = await stoppable(query, signal);
  if (error) throw new Error(`orders count failed (${error.code})`);
  return count ?? 0;
}

/**
 * The read was refused because nobody is signed in any more: the session
 * ended while the board was open (signed out in another tab, or the sign-in
 * expired and couldn't be renewed). The board then puts the orders away and
 * offers "Sign in again", instead of showing customers' details under
 * "Couldn't check for new orders" for ever.
 */
export class SessionEnded extends Error {
  constructor() {
    super("orders: not signed in");
    this.name = "SessionEnded";
  }
}

// 42501: permission denied (a signed-out request has no right to read
// orders). PGRST301/303: the sign-in token was refused or has expired.
const REFUSED_CODES = new Set(["42501", "PGRST301", "PGRST303"]);

/**
 * True only when the refusal's code fits AND the browser holds no session.
 * The code alone isn't enough: a signed-in owner can get 42501 too (a
 * column grant changed under an old tab), and sending them to sign in would
 * bounce straight back. getSession reads the browser's own copy (renewing
 * it if it has run out); no session there means signed out. An `error`
 * means it couldn't tell (the renewal failed on the network, say): that's
 * an ordinary failed read, retried, not "signed out".
 */
async function signedOut(supabase: Client, code: string | undefined) {
  if (!code || !REFUSED_CODES.has(code)) return false;
  const { data, error } = await supabase.auth.getSession();
  return !error && data.session === null;
}

/** The query, tied to `signal` when there is one. */
function stoppable<Q extends { abortSignal(signal: AbortSignal): Q }>(
  query: Q,
  signal?: AbortSignal,
): Q {
  return signal ? query.abortSignal(signal) : query;
}

/**
 * How long a move may wait for the database's answer. Without a limit, a
 * request stalled on patchy mobile data kept the row on "Saving…" for ever,
 * and while a move is saving the board holds every refresh (use-shop-
 * orders.ts, step 5): no new orders, though the status line said "Live".
 */
export const MOVE_TIMEOUT_MS = 15_000;

/**
 * Moves one order's delivery from the status the owner saw (`from`) to
 * `to`. The database refuses a move off the path (the trigger); the `from`
 * filter refuses a move made from an out-of-date card: if someone else has
 * moved the order meanwhile, no row matches and nothing changes ("stale"),
 * instead of, say, cancelling an order already out for delivery that this
 * owner still saw as new.
 *
 * Given up on after MOVE_TIMEOUT_MS ("failed"). The update may still have
 * reached the database: the board takes the move back on screen and then
 * refetches (use-move-delivery.ts, step 4), so it ends up showing what the
 * database holds either way.
 */
export async function moveDelivery(
  supabase: Client,
  orderId: string,
  from: DeliveryStatus,
  to: DeliveryStatus,
): Promise<{ ok: true } | { ok: false; reason: MoveRefusal }> {
  const { error } = await supabase
    .from("deliveries")
    .update({ status: to })
    .eq("order_id", orderId)
    .eq("status", from)
    .select("status")
    .abortSignal(AbortSignal.timeout(MOVE_TIMEOUT_MS))
    .single();
  if (!error) return { ok: true };
  const reason = moveRefusal(error);
  if (reason === "failed") console.error(`move failed (${error.code})`);
  return { ok: false, reason };
}

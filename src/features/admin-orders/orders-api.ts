// The orders board's database calls are made as the signed-in owner: in
// the browser (DECISIONS 2026-12-12, "Orders board talks to the database
// directly"), and the first page on the server with the session client,
// so the board arrives filled. No route in between on purpose: the
// database is the boundary. RLS limits the rows to the owner's shops,
// column grants limit what they can read and change, and a trigger limits
// the moves (migration 20261212110000_member_orders).
//
// Here: the move, and what the reads share (telling a signed-out refusal
// from any other failure, tying a request to its abort signal). The page
// read is board-read.ts; the pure parts are admin-order.ts and
// board-cursor.ts, with their tests.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { type MoveRefusal, moveRefusal } from "./admin-order";
import type { DeliveryStatus } from "./delivery-path";

type Client = SupabaseClient<Database>;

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
export async function signedOut(supabase: Client, code: string | undefined) {
  if (!code || !REFUSED_CODES.has(code)) return false;
  const { data, error } = await supabase.auth.getSession();
  return !error && data.session === null;
}

/** The query, tied to `signal` when there is one. */
export function stoppable<Q extends { abortSignal(signal: AbortSignal): Q }>(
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

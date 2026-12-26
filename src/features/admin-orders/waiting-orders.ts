// "New orders not on this page": the paid orders still waiting to be
// accepted that page 1 of the board doesn't show.
//
// Why it exists: the board lists orders by paid time, newest first, and a
// payment recorded late (its webhook was delayed and retried) keeps its
// real paid time. Its order can land on page 2 or 20, with nothing on
// page 1 to say so. So the read of page 1 also brings the shop's paid
// orders whose delivery is still 'placed', longest waiting first
// (board-read.ts, readWaiting), and the board lists the ones the page
// doesn't already show above the table. Page 1 then shows every new
// order, wherever it sorts. On a quiet day the list is empty: new orders
// are the newest rows of page 1.
//
// Later pages don't read or show it: there the owner is looking through
// older orders, and "N new paid orders have come in. Show newest" leads
// back to page 1.
//
// Pure, so tested alone. The read is capped (WAITING_READ), so the board
// never says how many are waiting in all: it shows the first few and says
// when there are more.
import type { AdminOrder } from "./admin-order";
import { PAGE_SIZE } from "./board-cursor";

/** How many waiting orders the board lists above the page. */
export const WAITING_SHOWN = 5;

/**
 * How many the read asks for: enough to fill the list even when every row
 * of the page on screen is itself waiting (those are left out), and one
 * more, to know whether there are more than the list shows.
 */
export const WAITING_READ = PAGE_SIZE + WAITING_SHOWN + 1;

export type WaitingElsewhere = {
  /** Waiting orders the page doesn't show, longest waiting first. */
  orders: AdminOrder[];
  /** There are more than `orders` holds. */
  more: boolean;
};

/**
 * `waiting` (as read, longest waiting first) without the orders on the
 * page and without the ones no longer 'placed': an order the owner has
 * just accepted shows its new status at once (optimistic-move.ts), so it
 * leaves this list at the tap, and comes back if the move is refused.
 */
export function waitingElsewhere(
  waiting: readonly AdminOrder[],
  onPage: readonly AdminOrder[],
): WaitingElsewhere {
  const shown = new Set(onPage.map((order) => order.id));
  const elsewhere = waiting.filter(
    (order) => order.status === "placed" && !shown.has(order.id),
  );
  return {
    orders: elsewhere.slice(0, WAITING_SHOWN),
    more: elsewhere.length > WAITING_SHOWN,
  };
}

// Fictional orders for the board's stories and tests (not used by the app).
import type { AdminOrder } from "../admin-order";
import {
  type BoardCursor,
  PAGE_SIZE,
  firstPosition,
  pageEdges,
} from "../board-cursor";
import type { PaidPage } from "../board-read";
import { WAITING_READ } from "../waiting-orders";

/** Newest paid first, ties by id, as `paid_at desc, id desc` sorts. */
function byPaidTime(a: AdminOrder, b: AdminOrder) {
  const at = Date.parse(b.paidAt ?? "") - Date.parse(a.paidAt ?? "");
  return at !== 0 ? at : a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * A page of `all` (paid orders) as the database serves it for `cursor`:
 * the same keyset rule as board-read.ts, over an array, for the stories'
 * and tests' fake reads.
 */
export function servePaidPage(
  all: readonly AdminOrder[],
  cursor: BoardCursor | null,
): PaidPage {
  const sorted = all.filter((o) => o.paidAt).sort(byPaidTime);
  const mark = cursor && {
    ...sampleOrder,
    id: cursor.id,
    paidAt: cursor.paidAt,
  };
  // byPaidTime(o, mark) < 0: o comes before the cursor (paid later).
  const past = !mark
    ? sorted
    : sorted.filter((o) =>
        cursor.dir === "before"
          ? byPaidTime(o, mark) > 0
          : byPaidTime(o, mark) < 0,
      );
  const orders =
    cursor?.dir === "after" ? past.slice(-PAGE_SIZE) : past.slice(0, PAGE_SIZE);
  const counts = {
    total: sorted.length,
    beyond: past.length,
    rows: orders.length,
  };
  return {
    orders,
    // As readWaiting serves them, on page 1 only: still "New", longest
    // waiting first.
    waiting: cursor
      ? []
      : sorted
          .filter((o) => o.status === "placed")
          .sort((a, b) => Date.parse(a.placedAt) - Date.parse(b.placedAt))
          .slice(0, WAITING_READ),
    total: sorted.length,
    refunded: sorted.filter((o) => o.refund).length,
    first: firstPosition(cursor, counts),
    ...pageEdges(cursor, counts),
    atTop: cursor?.dir === "after" && past.length <= PAGE_SIZE,
  };
}

export const sampleOrder: AdminOrder = {
  id: "0b7c2f4e-8a51-4d8a-9a51-2f4b0c9d1e23",
  placedAt: "2026-12-12T05:30:00+00:00",
  paidAt: "2026-12-12T05:31:00+00:00",
  customer: { name: "Asha Rao", phone: "9876543210" },
  // As the checkout saves it since 16 Dec 2026: the form's four fields on a
  // line each (formatDeliveryAddress). Older orders hold whatever was typed
  // into the one address box (longAddressOrder below).
  address:
    "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580031",
  status: "placed",
  statusChangedAt: "2026-12-12T05:31:00+00:00",
  refund: null,
  totalPaise: 13000,
  lines: [
    { name: { en: "Milk bread" }, quantity: 2 },
    { name: { en: "Rusk (200 g)" }, quantity: 1 },
  ],
};

/**
 * An order from before the address had separate fields, when the one box
 * took up to 500 characters: this one has eight lines, to check the board
 * shows all of it. The database still allows 500.
 */
export const longAddressOrder: AdminOrder = {
  ...sampleOrder,
  id: "5a2b7e93-df06-4c2f-8f06-7e9a51426378",
  address: [
    "Flat 304, Third Floor, B Wing",
    "Shri Siddharoodha Residency",
    "Plot 18 and 19, 4th Main, 7th Cross",
    "Behind the old water tank, Vidyanagar Extension",
    "Hubballi 580031",
    "Landmark: opposite the blue medical shop",
    "Gate code 4471; ring the second bell",
    "Leave with the security guard if nobody answers",
  ].join("\n"),
};

/** `count` letters with no space or hyphen to break at. */
const unbroken = (count: number) =>
  "Kulkarni".repeat(Math.ceil(count / 8)).slice(0, count);

/**
 * Valid input at its longest, written as single words: a 100-letter name
 * and 100- and 150-letter address lines (the checkout's own limits). No
 * space to wrap at, so only `break-words` keeps them inside the row.
 */
export const longWordsOrder: AdminOrder = {
  ...sampleOrder,
  id: "9e3d1c5a-7b2f-4e8a-b6d4-1f0a2c3e5d7b",
  customer: { name: unbroken(100), phone: "9876543210" },
  address: [unbroken(100), unbroken(150), "580031"].join("\n"),
};

/**
 * A festival order: twelve different items, to check the board lists every
 * one (it used to show three and "+ 9 more items").
 */
export const manyItemsOrder: AdminOrder = {
  ...sampleOrder,
  id: "c41d9a07-3b6e-4f15-a2c8-9d0e6f7b1a52",
  totalPaise: 98500,
  lines: [
    "Milk bread",
    "Ladi pav (6 pcs)",
    "Nankhatai (250 g)",
    "Plum cake (500 g)",
    "Rusk (200 g)",
    "Khara biscuit (250 g)",
    "Masala bun",
    "Dil pasand",
    "Honey cake slice",
    "Veg puff",
    "Butter cookies (200 g)",
    "Whole wheat bread",
  ].map((en, index) => ({ name: { en }, quantity: 1 + (index % 4) })),
};

const NAMES = ["Asha Rao", "Ravi Kulkarni", "Meera Hegde", "Farhan Khan"];
const STATUSES = ["placed", "confirmed", "packed", "delivered"] as const;
const PRODUCTS = ["Milk bread", "Ladi pav", "Nankhatai", "Plum cake", "Rusk"];

/**
 * `count` fictional orders, newest first, 50 minutes apart: enough to fill
 * several pages. Same output every time (no randomness), so stories
 * and their screenshots are stable.
 */
export function manyOrders(count: number, start = 0): AdminOrder[] {
  return Array.from({ length: count }, (_, i) => {
    const n = start + i;
    const placedAt = new Date(
      Date.parse("2026-12-12T05:30:00+00:00") - n * 50 * 60_000,
    ).toISOString();
    return {
      ...sampleOrder,
      // A spread of first digits, so each row shows its own reference.
      id: `${(((n + 1) * 2_654_435_761) % 2 ** 32).toString(16).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`,
      placedAt,
      paidAt: placedAt,
      statusChangedAt: placedAt,
      customer: {
        name: NAMES[n % NAMES.length]!,
        phone: `90000${String(n + 1).padStart(5, "0")}`,
      },
      // In a list longer than a page, only its first page holds orders
      // still "New", as on a real day: an older one would be listed above
      // the board's table (waiting-orders.ts). A single page of orders
      // (whatever `start`) keeps the full spread of statuses.
      status: STATUSES[i >= PAGE_SIZE && n % 4 === 0 ? 3 : n % 4]!,
      totalPaise: 4000 + (n % 7) * 1500,
      lines: Array.from({ length: 1 + (n % 5) }, (_, k) => ({
        name: { en: PRODUCTS[(n + k) % PRODUCTS.length]! },
        quantity: 1 + ((n + k) % 3),
      })),
    };
  });
}

// What the orders board's hooks share: the database and Realtime calls
// they make (swappable for fakes in stories and tests), the cache keys,
// and the shape of the server's first read. use-shop-orders.ts keeps a
// page current; use-move-delivery.ts saves a move.
import { watchForSignOut } from "@/features/admin/session-hint";
import { createClient } from "@/lib/supabase/browser";
import type { MoveRefusal } from "./admin-order";
import { type BoardCursor, cursorKey } from "./board-cursor";
import { type PaidPage, fetchPaidPage } from "./board-read";
import type { DeliveryStatus } from "./delivery-path";
import { moveDelivery } from "./orders-api";
import { type SubscribeToShop, subscribeToShop } from "./shop-channel";

export type ShopOrdersDeps = {
  fetchPage: (
    shopId: string,
    /** The page: null for page 1 (the newest), else a cursor. */
    cursor: BoardCursor | null,
    /** Aborted when the read is dropped (TanStack Query's signal). */
    signal?: AbortSignal,
  ) => Promise<PaidPage>;
  move: (
    orderId: string,
    from: DeliveryStatus,
    to: DeliveryStatus,
  ) => Promise<{ ok: true } | { ok: false; reason: MoveRefusal }>;
  subscribe: SubscribeToShop;
  /** Does the browser have a network? Asked before a move starts. */
  isOnline: () => boolean;
  /**
   * Is anyone signed in, from the browser's own copy of the session (the
   * shared cookies, no network)? null: it couldn't tell.
   */
  hasSession: () => Promise<boolean | null>;
  /** Calls `check` when the session may have ended (session-hint.ts). */
  watchSession: (check: () => void) => () => void;
};

export const realShopOrdersDeps: ShopOrdersDeps = {
  fetchPage: (shopId, cursor, signal) =>
    fetchPaidPage(createClient(), shopId, cursor, signal),
  move: (orderId, from, to) => moveDelivery(createClient(), orderId, from, to),
  subscribe: subscribeToShop,
  hasSession: async () => {
    const { data, error } = await createClient().auth.getSession();
    return error ? null : data.session !== null;
  },
  watchSession: watchForSignOut,
  // false only when the browser is sure there's no network (airplane mode,
  // Wi-Fi off). true can still be wrong (connected, but no internet): then
  // the move's request fails and is taken back.
  isOnline: () => navigator.onLine,
};

/**
 * Everything the shop's board caches. The prefix for refreshing
 * (invalidate) and for dropping it all when the owner signs out. Never
 * write through it: anything else cached under it one day would be handed
 * to a page-shaped update.
 */
export const shopOrdersKey = (shopId: string) => ["shop-orders", shopId];
/**
 * Every cached page (PaidPage) and nothing else: the prefix for writing
 * into pages, as an optimistic move does.
 */
export const pagesKey = (shopId: string) => [...shopOrdersKey(shopId), "page"];
/** One page of the board, named by its cursor ("newest" for page 1). */
export const pageKey = (shopId: string, cursor: BoardCursor | null) => [
  ...pagesKey(shopId),
  cursorKey(cursor),
];
/** Every move on this shop's board, to ask "is one saving?". */
export const moveKey = (shopId: string) => ["move-delivery", shopId];

/** What the server read for the first render. */
export type InitialBoard = {
  /** The page in the URL when the server read it. */
  cursor: BoardCursor | null;
  data: PaidPage;
  /**
   * When the server read it (the Next.js server's clock): how old the
   * first read is, so a minutes-old answer isn't shown as fresh.
   */
  openedAt: string;
};

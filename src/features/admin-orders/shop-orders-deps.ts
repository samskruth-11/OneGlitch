// What the orders board's hooks share: the database and Realtime calls
// they make (swappable for fakes in stories and tests), the cache keys,
// and the shape of the server's first read. use-shop-orders.ts keeps a
// page current; use-move-delivery.ts saves a move.
import { createClient } from "@/lib/supabase/browser";
import type { MoveRefusal } from "./admin-order";
import type { DeliveryStatus } from "./delivery-path";
import {
  type BoardPage,
  type PageRequest,
  fetchBoardPage,
  moveDelivery,
} from "./orders-api";
import { type SubscribeToShop, subscribeToShop } from "./shop-channel";

export type ShopOrdersDeps = {
  fetchPage: (
    shopId: string,
    view: PageRequest,
    /** Aborted when the read is dropped (TanStack Query's signal). */
    signal?: AbortSignal,
  ) => Promise<BoardPage>;
  move: (
    orderId: string,
    from: DeliveryStatus,
    to: DeliveryStatus,
  ) => Promise<{ ok: true } | { ok: false; reason: MoveRefusal }>;
  subscribe: SubscribeToShop;
  /** Does the browser have a network? Asked before a move starts. */
  isOnline: () => boolean;
};

export const realShopOrdersDeps: ShopOrdersDeps = {
  fetchPage: (shopId, view, signal) =>
    fetchBoardPage(createClient(), shopId, view, signal),
  move: (orderId, from, to) => moveDelivery(createClient(), orderId, from, to),
  subscribe: subscribeToShop,
  // false only when the browser is sure there's no network (airplane mode,
  // Wi-Fi off). true can still be wrong (connected, but no internet): then
  // the move's request fails and is taken back.
  isOnline: () => navigator.onLine,
};

/** Every cached page of the shop's board (a prefix of each page's key). */
export const shopOrdersKey = (shopId: string) => ["shop-orders", shopId];
/** One page of the board, as `{ page, asOf }` (the pin) names it. */
export const pageKey = (shopId: string, view: PageRequest) => [
  ...shopOrdersKey(shopId),
  view.page,
  view.asOf,
];
/** Every move on this shop's board, to ask "is one saving?". */
export const moveKey = (shopId: string) => ["move-delivery", shopId];

/** What the server read for the first render. */
export type InitialBoard = {
  view: PageRequest;
  data: BoardPage;
  /** When the server read it: the pin of a later page opened directly. */
  openedAt: string;
};

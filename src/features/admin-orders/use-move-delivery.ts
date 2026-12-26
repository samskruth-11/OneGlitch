"use client";

// Moving an order along, optimistically (Step 40): the board shows the
// new status the moment the owner taps, and takes it back if the database
// refuses or the request fails.
//
// In order, for one move:
//   1. onMutate: cancel any page fetch that's running, then write the new
//      status into every cached page of the shop (pagesKey: pages only,
//      not the board's "new orders" count; applyMove: the
//      page on screen, and pages visited or fetched ahead, so going back
//      to one never shows the old status). Cancelling first matters: a
//      fetch that started before the tap would land after it with the old
//      status and silently undo the move on screen.
//   2. mutationFn: the database's update, from the status the owner saw
//      (`from`), so a move made from an out-of-date row is refused
//      ("stale") instead of applied. A refusal throws MoveRefused.
//   3. onError (refused, or the request failed): put `from` back, only if
//      the order still shows `to` (undoMove), so a newer status from a
//      refetch, or another order's pending move, is never undone.
//   4. onSettled: refreshBoard. While any move is saving, useShopOrders
//      holds every refetch (Realtime pings, the 30 s check, "Check now",
//      window focus) and runs one when the last move has settled: a refetch
//      mid-save could read the row before the update commits and flip it
//      back. So the board shows the database's truth once all moves land,
//      and a move is applied exactly once (applyMove sets, never steps).
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MoveRefusal } from "./admin-order";
import type { DeliveryStatus } from "./delivery-path";
import { applyMove, undoMove } from "./optimistic-move";
import type { PaidPage } from "./board-read";
import {
  type ShopOrdersDeps,
  moveKey,
  pagesKey,
  realShopOrdersDeps,
} from "./shop-orders-deps";

export type MoveRequest = {
  orderId: string;
  /** The status the owner saw: the move applies only if it's still that. */
  from: DeliveryStatus;
  to: DeliveryStatus;
};

/** The database said no; `reason` is what the board explains. */
export class MoveRefused extends Error {
  constructor(readonly reason: MoveRefusal) {
    super(`move refused (${reason})`);
    this.name = "MoveRefused";
  }
}

export function useMoveDelivery(
  shopId: string,
  refreshBoard: () => void,
  deps: ShopOrdersDeps = realShopOrdersDeps,
) {
  const queryClient = useQueryClient();
  // Pages only: the board also caches a "new orders" count under the shop's
  // prefix, a number, which applyMove can't take.
  const key = pagesKey(shopId);

  return useMutation({
    mutationKey: moveKey(shopId),
    // Never kept to send later. TanStack Query's default ("online") pauses
    // a mutation started while the browser says it's offline and sends it
    // when the network returns: an hour later the order would be cancelled
    // by a tap the owner has forgotten (ruled out, 15 Dec 2026).
    // "always" runs it at once, so with no
    // network the request fails and step 3 takes the move back. The board
    // doesn't even start a move while offline (orders-board.tsx); this
    // covers the browser being wrong about the network.
    networkMode: "always",
    mutationFn: async ({ orderId, from, to }: MoveRequest) => {
      const result = await deps.move(orderId, from, to);
      if (!result.ok) throw new MoveRefused(result.reason);
    },
    onMutate: async ({ orderId, to }) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueriesData<PaidPage>(
        { queryKey: key },
        (data) => data && applyMove(data, orderId, to),
      );
    },
    onError: (_error, { orderId, from, to }) => {
      queryClient.setQueriesData<PaidPage>(
        { queryKey: key },
        (data) => data && undoMove(data, orderId, from, to),
      );
    },
    onSettled: refreshBoard,
  });
}

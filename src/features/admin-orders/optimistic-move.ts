// Step 40: an owner's move shows at once, before the database answers, and
// is taken back if the database refuses it. These two functions change one
// cached page of the board (a BoardPage); use-move-delivery.ts runs them
// over every cached page of the shop (the one on screen, and pages visited
// or prefetched), from the move's onMutate and onError. Pure, so tested
// alone.
//
// Both *set* a status rather than step it forward, so running one twice
// gives the same result: a move applied, then confirmed by a refetch that
// brings the same status, can't end up two steps ahead.
import type { DeliveryStatus } from "./delivery-path";
import type { BoardPage } from "./orders-api";

/** Sets one order's status. Untouched orders keep their identity. */
function setStatus(
  data: BoardPage,
  orderId: string,
  status: DeliveryStatus,
  onlyIf: (current: DeliveryStatus) => boolean,
): BoardPage {
  const index = data.orders.findIndex((o) => o.id === orderId);
  const order = data.orders[index];
  if (!order || order.status === status || !onlyIf(order.status)) return data;
  const orders = [...data.orders];
  orders[index] = { ...order, status };
  return { ...data, orders };
}

/** The move as the owner expects it to end: shown before it's saved. */
export function applyMove(
  data: BoardPage,
  orderId: string,
  to: DeliveryStatus,
): BoardPage {
  return setStatus(data, orderId, to, () => true);
}

/**
 * Takes a refused move back: `from` again, but only if the order still
 * shows `to`. If something newer has replaced it meanwhile (a refetch with
 * the truth), that stays: rolling back must never overwrite newer data.
 */
export function undoMove(
  data: BoardPage,
  orderId: string,
  from: DeliveryStatus,
  to: DeliveryStatus,
): BoardPage {
  return setStatus(data, orderId, from, (current) => current === to);
}

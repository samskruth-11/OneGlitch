// Step 40: an owner's move shows at once, before the database answers, and
// is taken back if the database refuses it. These two functions change one
// cached page of the board (a PaidPage, or anything with its `orders`), in
// its rows and in its list of waiting orders;
// use-move-delivery.ts runs them over every cached page of the shop (the
// one on screen, and pages visited or prefetched), from the move's
// onMutate and onError. Pure, so tested alone.
//
// Both *set* a status rather than step it forward, so running one twice
// gives the same result: a move applied, then confirmed by a refetch that
// brings the same status, can't end up two steps ahead.
import type { AdminOrder } from "./admin-order";
import type { DeliveryStatus } from "./delivery-path";

/**
 * A cached page: its rows, and its list of orders still waiting to be
 * accepted (waiting-orders.ts), which can hold the same order or one from
 * another page. The rest is kept as is.
 */
type WithOrders = { orders: AdminOrder[]; waiting?: AdminOrder[] };

/** Sets one order's status in a list; the same list back if nothing changed. */
function setIn(
  orders: AdminOrder[],
  orderId: string,
  status: DeliveryStatus,
  onlyIf: (current: DeliveryStatus) => boolean,
): AdminOrder[] {
  const index = orders.findIndex((o) => o.id === orderId);
  const order = orders[index];
  if (!order || order.status === status || !onlyIf(order.status)) return orders;
  const changed = [...orders];
  changed[index] = { ...order, status };
  return changed;
}

/** Sets one order's status in both lists. Untouched orders keep their identity. */
function setStatus<P extends WithOrders>(
  data: P,
  orderId: string,
  status: DeliveryStatus,
  onlyIf: (current: DeliveryStatus) => boolean,
): P {
  const orders = setIn(data.orders, orderId, status, onlyIf);
  const waiting = data.waiting && setIn(data.waiting, orderId, status, onlyIf);
  if (orders === data.orders && waiting === data.waiting) return data;
  return { ...data, orders, ...(waiting && { waiting }) };
}

/** The move as the owner expects it to end: shown before it's saved. */
export function applyMove<P extends WithOrders>(
  data: P,
  orderId: string,
  to: DeliveryStatus,
): P {
  return setStatus(data, orderId, to, () => true);
}

/**
 * Takes a refused move back: `from` again, but only if the order still
 * shows `to`. If something newer has replaced it meanwhile (a refetch with
 * the truth), that stays: rolling back must never overwrite newer data.
 */
export function undoMove<P extends WithOrders>(
  data: P,
  orderId: string,
  from: DeliveryStatus,
  to: DeliveryStatus,
): P {
  return setStatus(data, orderId, from, (current) => current === to);
}

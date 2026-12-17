// The path a delivery moves along, as the orders board shows it. The
// database enforces the same path (public.allowed_delivery_moves and its
// trigger, migration 20261212110000_member_orders); delivery-path.test.ts
// reads that migration and fails if the two ever differ.
//
//   placed → confirmed → packed → out_for_delivery → delivered
//   any of the first four → cancelled; delivered and cancelled are final.
import type { Database } from "@/lib/supabase/database.types";

export type DeliveryStatus = Database["public"]["Enums"]["delivery_status"];

export const DELIVERY_MOVES: Record<DeliveryStatus, readonly DeliveryStatus[]> =
  {
    placed: ["confirmed", "cancelled"],
    confirmed: ["packed", "cancelled"],
    packed: ["out_for_delivery", "cancelled"],
    out_for_delivery: ["delivered", "cancelled"],
    delivered: [],
    cancelled: [],
  };

/** A status an order moves forward to (each has its own button). */
export type ForwardStatus = Exclude<DeliveryStatus, "placed" | "cancelled">;

// The forward half of DELIVERY_MOVES, typed so the board can only offer a
// forward move (the test checks the two agree).
const NEXT_STEP: Record<DeliveryStatus, ForwardStatus | null> = {
  placed: "confirmed",
  confirmed: "packed",
  packed: "out_for_delivery",
  out_for_delivery: "delivered",
  delivered: null,
  cancelled: null,
};

/** The one step forward from here, or null when the order is finished. */
export function nextStep(status: DeliveryStatus): ForwardStatus | null {
  return NEXT_STEP[status];
}

export function canCancel(status: DeliveryStatus): boolean {
  return DELIVERY_MOVES[status].includes("cancelled");
}

/** Orders still to work on: not delivered, not cancelled. */
export function isOpen(status: DeliveryStatus): boolean {
  return DELIVERY_MOVES[status].length > 0;
}

// The landing page's "Try it" board: sample orders from Kesari Oven, held
// in the browser only (never real orders; nothing is saved). The first is
// the hero's order; a visitor moves it along with the real board's buttons
// and words. Prices are Kesari Oven's real ones, in paise.
import {
  type DeliveryStatus,
  nextStep,
} from "@/features/admin-orders/delivery-path";
import { orderTotal, SAMPLE_ORDER } from "./sample-order";

export type BoardOrder = {
  number: number;
  placedAt: string;
  items: string;
  paise: number;
  status: DeliveryStatus;
};

/** A board line's items: "Ladi pav ×2, Milk bread, Benne biscuit". */
export function itemsSummary(
  lines: readonly { shortName: string; quantity: number }[],
): string {
  return lines
    .map((line) =>
      line.quantity > 1
        ? `${line.shortName} ×${line.quantity}`
        : line.shortName,
    )
    .join(", ");
}

/**
 * Newest first, like the real board. The first is the hero's order, built
 * from it; the others are Kesari Oven orders from earlier that morning.
 */
export const SAMPLE_BOARD: readonly BoardOrder[] = [
  {
    number: SAMPLE_ORDER.number,
    placedAt: SAMPLE_ORDER.placedAt,
    items: itemsSummary(SAMPLE_ORDER.lines),
    paise: orderTotal(SAMPLE_ORDER.lines),
    status: "placed",
  },
  {
    number: 4820,
    placedAt: "8:31 am",
    items: "Black forest cake",
    paise: 45000,
    status: "placed",
  },
  {
    number: 4819,
    placedAt: "8:05 am",
    items: "Nankhatai ×2",
    paise: 24000,
    status: "packed",
  },
  {
    number: 4818,
    placedAt: "7:52 am",
    items: "Brown bread, Vanilla cupcake ×4",
    paise: 17500,
    status: "out_for_delivery",
  },
  {
    number: 4817,
    placedAt: "7:40 am",
    items: "Ladi pav ×3",
    paise: 12000,
    status: "delivered",
  },
  {
    number: 4816,
    placedAt: "7:31 am",
    items: "Milk bread ×2, Benne biscuit",
    paise: 18000,
    status: "delivered",
  },
  {
    number: 4815,
    placedAt: "7:18 am",
    items: "Plum cake, Nankhatai",
    paise: 44000,
    status: "delivered",
  },
];

/**
 * One step forward, by the real board's rule (nextStep), so the demo can't
 * offer a move the product doesn't. A delivered order starts over, so the
 * visitor can play again.
 */
export function moveAlong(status: DeliveryStatus): DeliveryStatus {
  return nextStep(status) ?? "placed";
}

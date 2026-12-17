// The order the landing page's hero shows on its slip: a sample, not a real
// order (nobody's details are on it), built from Kesari Oven's real
// products and prices so it matches the shop a visitor can open. Money in
// integer paise, like everywhere else; the totals are worked out here, not
// typed in, so the slip can't show a sum that doesn't add up.
//
// Sample data, like the seed's products: names and the time live here once
// (the slip, the "How an order travels" pictures and the try-it board all
// read them); the words around them are in en.json.
import type { DeliveryStatus } from "@/features/admin-orders/delivery-path";

export type SampleLine = {
  name: string;
  /** The name on a busy board line: "Milk bread" for "Milk bread, 400 g". */
  shortName: string;
  paise: number;
  quantity: number;
  /** The product's photo in Storage (the seed's path). */
  imagePath: string;
};

export const SAMPLE_ORDER = {
  shop: { slug: "kesari-oven", name: "Kesari Oven", city: "Hubballi" },
  number: 4821,
  /** When it was placed, as the slip and the board show it. */
  placedAt: "8:42 am",
  lines: [
    {
      name: "Ladi pav (6 pcs)",
      shortName: "Ladi pav",
      paise: 4000,
      quantity: 2,
      imagePath: "kesari-oven/ladi-pav-6.avif",
    },
    {
      name: "Milk bread, 400 g",
      shortName: "Milk bread",
      paise: 4500,
      quantity: 1,
      imagePath: "kesari-oven/milk-bread-400g.avif",
    },
    {
      name: "Benne biscuit, 200 g",
      shortName: "Benne biscuit",
      paise: 9000,
      quantity: 1,
      imagePath: "kesari-oven/benne-biscuit-200g.avif",
    },
  ],
  /** Where the slip's status track stops: the order has been packed. */
  status: "packed",
} as const satisfies {
  shop: { slug: string; name: string; city: string };
  number: number;
  placedAt: string;
  lines: readonly SampleLine[];
  status: DeliveryStatus;
};

export function lineTotal(line: SampleLine): number {
  return line.paise * line.quantity;
}

export function orderTotal(lines: readonly SampleLine[]): number {
  return lines.reduce((sum, line) => sum + lineTotal(line), 0);
}

/** The slip's status track, left to right (a cancelled order has none). */
export const SLIP_STEPS = [
  "placed",
  "confirmed",
  "packed",
  "out_for_delivery",
  "delivered",
] as const satisfies readonly DeliveryStatus[];

export type SlipStep = (typeof SLIP_STEPS)[number];

/** How far along the track a step sits: 0 at the start, 1 at the end. */
export function stepProgress(step: SlipStep): number {
  return SLIP_STEPS.indexOf(step) / (SLIP_STEPS.length - 1);
}

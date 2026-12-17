import { describe, expect, it } from "vitest";
import {
  lineTotal,
  SAMPLE_ORDER,
  SLIP_STEPS,
  orderTotal,
  stepProgress,
} from "./sample-order";

describe("the landing page's sample order", () => {
  it("adds up: 2 × ₹40 + ₹45 + ₹90 = ₹215", () => {
    expect(SAMPLE_ORDER.lines.map(lineTotal)).toEqual([8000, 4500, 9000]);
    expect(orderTotal(SAMPLE_ORDER.lines)).toBe(21500);
  });

  it("uses Kesari Oven's real prices, in paise", () => {
    expect(SAMPLE_ORDER.lines.map((line) => [line.name, line.paise])).toEqual([
      ["Ladi pav (6 pcs)", 4000],
      ["Milk bread, 400 g", 4500],
      ["Benne biscuit, 200 g", 9000],
    ]);
  });
});

describe("stepProgress", () => {
  it("is how far along the track a step sits, 0 to 1", () => {
    expect(stepProgress("placed")).toBe(0);
    expect(stepProgress("packed")).toBe(0.5);
    expect(stepProgress("delivered")).toBe(1);
  });

  it("follows the order of the track", () => {
    expect(SLIP_STEPS).toEqual([
      "placed",
      "confirmed",
      "packed",
      "out_for_delivery",
      "delivered",
    ]);
  });
});

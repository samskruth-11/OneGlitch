import { describe, expect, it } from "vitest";
import { MAX_QUANTITY, stepQuantity } from "./quantity";

describe("stepQuantity", () => {
  it.each([
    [1, 1, 2],
    [2, -1, 1],
    [1, -1, 0],
    [0, -1, 0],
    [MAX_QUANTITY, 1, MAX_QUANTITY],
    [MAX_QUANTITY - 1, 1, MAX_QUANTITY],
  ] as const)("%i with %i gives %i", (value, delta, expected) => {
    expect(stepQuantity(value, delta)).toBe(expected);
  });

  it("respects a custom minimum and maximum", () => {
    expect(stepQuantity(1, -1, { min: 1 })).toBe(1);
    expect(stepQuantity(5, 1, { max: 5 })).toBe(5);
  });

  it("pulls a value that's already out of range back inside", () => {
    expect(stepQuantity(50, -1)).toBe(MAX_QUANTITY);
  });

  it.each([2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses %s",
    (value) => {
      expect(() => stepQuantity(value, 1)).toThrow(RangeError);
    },
  );
});

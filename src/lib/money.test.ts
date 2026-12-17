import { describe, expect, it } from "vitest";
import { formatPaise, isPaise } from "./money";

describe("isPaise", () => {
  it.each([0, 1, 4550, Number.MAX_SAFE_INTEGER])("accepts %s", (value) => {
    expect(isPaise(value)).toBe(true);
  });

  it.each([-1, 45.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    "rejects %s",
    (value) => {
      expect(isPaise(value)).toBe(false);
    },
  );
});

describe("formatPaise", () => {
  it.each([
    [4000, "₹40"],
    [4550, "₹45.50"],
    [4505, "₹45.05"],
    [1, "₹0.01"],
    [0, "₹0"],
    [85000, "₹850"],
    // Indian digit grouping: lakhs and crores, not thousands and millions.
    [12345000, "₹1,23,450"],
    [1234567891, "₹1,23,45,678.91"],
  ])("formats %i paise as %s", (paise, expected) => {
    expect(formatPaise(paise)).toBe(expected);
  });

  it.each([-100, 45.5, Number.NaN])("throws for %s", (paise) => {
    expect(() => formatPaise(paise)).toThrow(RangeError);
  });
});

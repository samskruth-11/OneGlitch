import { describe, expect, it } from "vitest";
import { contrastRatio, hexToRgb, relativeLuminance } from "@/lib/contrast";

describe("hexToRgb", () => {
  it("reads 6-digit hex in either case", () => {
    expect(hexToRgb("#a4461e")).toEqual([164, 70, 30]);
    expect(hexToRgb("#A4461E")).toEqual([164, 70, 30]);
  });

  it.each(["a4461e", "#fff", "#12345g", "rgb(0 0 0)", ""])(
    "rejects %j",
    (bad) => {
      expect(() => hexToRgb(bad)).toThrow(RangeError);
    },
  );
});

describe("relativeLuminance", () => {
  it("is 0 for black and 1 for white", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#ffffff")).toBe(1);
  });
});

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBe(21);
    expect(contrastRatio("#a4461e", "#a4461e")).toBe(1);
  });

  it("doesn't depend on the order of the two colours", () => {
    expect(contrastRatio("#1c1712", "#f6f1e9")).toBe(
      contrastRatio("#f6f1e9", "#1c1712"),
    );
  });

  it("matches the well-known value for #767676 on white (about 4.54)", () => {
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });
});

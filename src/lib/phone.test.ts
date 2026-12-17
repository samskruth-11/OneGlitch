import { describe, expect, it } from "vitest";
import { formatMobile } from "./phone";

describe("formatMobile", () => {
  it("spaces a 10-digit mobile number 5 + 5, as Indians write it", () => {
    expect(formatMobile("9876543210")).toBe("98765 43210");
  });

  it("leaves anything else as it is", () => {
    expect(formatMobile("12345")).toBe("12345");
  });
});

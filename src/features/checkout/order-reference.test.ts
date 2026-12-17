import { describe, expect, it } from "vitest";
import { orderReference } from "./order-reference";

describe("orderReference", () => {
  it("is the first 8 characters of the order id, in capitals", () => {
    expect(orderReference("0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f")).toBe(
      "0B7C2F4E",
    );
  });

  it("skips the id's dashes", () => {
    expect(orderReference("0b7c-2f4e-9a51")).toBe("0B7C2F4E");
  });
});

import { describe, expect, it } from "vitest";
import { orderProblem } from "./order-problem";

const names: Record<string, string> = {
  "plum-cake": "Plum cake, 500 g",
  "ladi-pav": "Ladi pav (6 pcs)",
};
const nameOf = (slug: string) => names[slug];

describe("orderProblem", () => {
  it("sends field messages back to their fields", () => {
    expect(
      orderProblem(
        {
          ok: false,
          reason: "invalid_customer",
          fieldErrors: { phone: "Enter a 10-digit Indian mobile number." },
        },
        nameOf,
      ),
    ).toEqual({
      kind: "fields",
      fieldErrors: { phone: "Enter a 10-digit Indian mobile number." },
    });
  });

  it("names what sold out and refreshes the catalogue", () => {
    expect(
      orderProblem(
        { ok: false, reason: "sold_out", slugs: ["plum-cake", "ladi-pav"] },
        nameOf,
      ),
    ).toEqual({
      kind: "message",
      key: "soldOut",
      names: ["Plum cake, 500 g", "Ladi pav (6 pcs)"],
      refresh: true,
    });
  });

  it("leaves out names the page doesn't know", () => {
    expect(
      orderProblem(
        { ok: false, reason: "unknown_product", slugs: ["old-rusk"] },
        nameOf,
      ),
    ).toMatchObject({ key: "noLongerSold", names: [], refresh: true });
  });

  it.each([
    ["invalid_cart", "cartChanged", true],
    ["unknown_shop", "cartChanged", true],
    ["checkout_key_reused", "cartChanged", true],
    ["payment_in_progress", "paymentInProgress", false],
    ["total_too_large", "tooLarge", false],
    ["rate_limited", "rateLimited", false],
    ["unavailable", "unavailable", false],
    ["payment_unavailable", "paymentUnavailable", false],
  ] as const)("%s → %s (refresh: %s)", (reason, key, refresh) => {
    expect(orderProblem({ ok: false, reason }, nameOf)).toEqual({
      kind: "message",
      key,
      names: [],
      refresh,
    });
  });
});

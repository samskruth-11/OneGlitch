import { describe, expect, it } from "vitest";
import { orderProblem } from "./order-problem";

const CAKE = "11111111-1111-4111-8111-111111111111";
const PAV = "22222222-2222-4222-8222-222222222222";
const names: Record<string, string> = {
  [CAKE]: "Plum cake, 500 g",
  [PAV]: "Ladi pav (6 pcs)",
};
const nameOf = (productId: string) => names[productId];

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

  it("names what sold out, by product id, and refreshes the catalogue", () => {
    expect(
      orderProblem(
        { ok: false, reason: "sold_out", productIds: [CAKE, PAV] },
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
        {
          ok: false,
          reason: "unknown_product",
          productIds: ["33333333-3333-4333-8333-333333333333"],
        },
        nameOf,
      ),
    ).toMatchObject({ key: "noLongerSold", names: [], refresh: true });
  });

  it.each([
    ["invalid_cart", "cartChanged", true],
    ["unknown_shop", "cartChanged", true],
    ["payment_in_progress", "paymentInProgress", false],
    ["paid_earlier", "paidEarlier", false],
    ["phone_busy", "phoneBusy", false],
    ["checkout_busy", "checkoutBusy", false],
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

import { describe, expect, it } from "vitest";
import { orderTotal, SAMPLE_ORDER } from "./sample-order";
import { itemsSummary, moveAlong, SAMPLE_BOARD } from "./sample-board";

describe("the landing page's sample board", () => {
  it("starts with the hero's order: same total, time and items", () => {
    const [first] = SAMPLE_BOARD;
    expect(first).toMatchObject({
      number: SAMPLE_ORDER.number,
      status: "placed",
      paise: orderTotal(SAMPLE_ORDER.lines),
      placedAt: SAMPLE_ORDER.placedAt,
      items: "Ladi pav ×2, Milk bread, Benne biscuit",
    });
  });

  it("lists the orders newest first", () => {
    const numbers = SAMPLE_BOARD.map((order) => order.number);
    expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
  });
});

describe("itemsSummary", () => {
  it("lists short names, with a count only when there's more than one", () => {
    expect(
      itemsSummary([
        { shortName: "Ladi pav", quantity: 3 },
        { shortName: "Nankhatai", quantity: 1 },
      ]),
    ).toBe("Ladi pav ×3, Nankhatai");
  });
});

describe("moveAlong", () => {
  it("takes an order one step forward, like the real board", () => {
    expect(moveAlong("placed")).toBe("confirmed");
    expect(moveAlong("confirmed")).toBe("packed");
    expect(moveAlong("packed")).toBe("out_for_delivery");
    expect(moveAlong("out_for_delivery")).toBe("delivered");
  });

  it("starts over once the order is delivered, so the demo never ends", () => {
    expect(moveAlong("delivered")).toBe("placed");
  });
});

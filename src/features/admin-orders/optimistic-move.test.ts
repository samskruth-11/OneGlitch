import { describe, expect, it } from "vitest";
import { manyOrders } from "./components/order-fixtures";
import { applyMove, undoMove } from "./optimistic-move";
import type { BoardPage } from "./orders-api";

// One page: orders 0–4 (placed, confirmed, packed, delivered, placed).
function board(): BoardPage {
  return { orders: manyOrders(5), total: 5, newer: 0 };
}

const status = (data: BoardPage, id: string) =>
  data.orders.find((o) => o.id === id)!.status;

describe("applyMove", () => {
  it("shows the new status at once", () => {
    const data = board();
    const [first, second] = data.orders;
    const next = applyMove(data, second!.id, "confirmed");
    expect(status(next, second!.id)).toBe("confirmed");
    // Other orders weren't touched: same objects (React skips their rows).
    expect(next.orders[0]).toBe(first);
    // …and nothing was changed in place.
    expect(status(data, second!.id)).toBe(second!.status);
  });

  it("gives the same result when applied twice", () => {
    const data = board();
    const id = data.orders[0]!.id;
    const once = applyMove(data, id, "confirmed");
    expect(applyMove(once, id, "confirmed")).toBe(once);
  });

  it("leaves the page alone for an order that isn't on it", () => {
    const data = board();
    expect(applyMove(data, "not-here", "confirmed")).toBe(data);
  });
});

describe("undoMove", () => {
  it("puts the status back when the order still shows the move", () => {
    const data = board();
    const order = data.orders[0]!; // placed
    const moved = applyMove(data, order.id, "confirmed");
    expect(
      status(undoMove(moved, order.id, "placed", "confirmed"), order.id),
    ).toBe("placed");
  });

  it("never overwrites something newer (a refetch brought the truth)", () => {
    const data = board();
    const order = data.orders[0]!;
    // The move to confirmed was refused because someone cancelled it, and
    // a refetch has already shown "cancelled".
    const truth = applyMove(data, order.id, "cancelled");
    expect(undoMove(truth, order.id, "placed", "confirmed")).toBe(truth);
  });

  it("only touches its own order (another move may be pending)", () => {
    const data = board();
    const [a, b] = data.orders;
    const both = applyMove(
      applyMove(data, a!.id, "confirmed"),
      b!.id,
      "packed",
    );
    const undone = undoMove(both, a!.id, "placed", "confirmed");
    expect(status(undone, a!.id)).toBe("placed");
    expect(status(undone, b!.id)).toBe("packed");
  });
});

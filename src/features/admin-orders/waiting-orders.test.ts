import { describe, expect, it } from "vitest";
import type { AdminOrder } from "./admin-order";
import { sampleOrder } from "./components/order-fixtures";
import {
  WAITING_READ,
  WAITING_SHOWN,
  waitingElsewhere,
} from "./waiting-orders";

const order = (n: number, status: AdminOrder["status"] = "placed") => ({
  ...sampleOrder,
  id: `order-${n}`,
  status,
});
const ids = (orders: AdminOrder[]) => orders.map((o) => o.id);

describe("waitingElsewhere", () => {
  it("is empty when every waiting order is on the page", () => {
    const page = [order(1), order(2), order(3, "delivered")];
    expect(waitingElsewhere([order(1), order(2)], page)).toEqual({
      orders: [],
      more: false,
    });
  });

  it("lists a waiting order the page doesn't show, in the order read", () => {
    // 7 was paid hours ago and recorded late: it's on a later page.
    const waiting = [order(7), order(1), order(8)];
    const { orders, more } = waitingElsewhere(waiting, [order(1), order(2)]);
    expect(ids(orders)).toEqual(["order-7", "order-8"]);
    expect(more).toBe(false);
  });

  it("drops an order the owner has just accepted", () => {
    const waiting = [order(7, "confirmed"), order(8)];
    expect(ids(waitingElsewhere(waiting, []).orders)).toEqual(["order-8"]);
  });

  it("shows the first few and says there are more", () => {
    const waiting = Array.from({ length: WAITING_SHOWN + 1 }, (_, n) =>
      order(n),
    );
    const { orders, more } = waitingElsewhere(waiting, []);
    expect(orders).toHaveLength(WAITING_SHOWN);
    expect(ids(orders)[0]).toBe("order-0");
    expect(more).toBe(true);
    expect(waitingElsewhere(waiting.slice(1), []).more).toBe(false);
  });

  it("reads enough to fill the list when the whole page is waiting", () => {
    // The newest 10 are the page; the read's oldest 6 are elsewhere.
    const waiting = Array.from({ length: WAITING_READ }, (_, n) => order(n));
    const page = waiting.slice(-10);
    const { orders, more } = waitingElsewhere(waiting, page);
    expect(orders).toHaveLength(WAITING_SHOWN);
    expect(more).toBe(true);
  });
});

// fetchPaidPage against a fake Supabase client that records each query's
// calls and answers like PostgREST would.
import { describe, expect, it } from "vitest";
import type { BoardCursor } from "./board-cursor";
import { fetchPaidPage } from "./board-read";
import {
  type Answer,
  type Call,
  fakeClient,
  has,
} from "@/lib/supabase/fake-client";
import { SessionEnded } from "./orders-api";
import { WAITING_READ } from "./waiting-orders";

const shopId = "11111111-1111-4111-8111-111111111111";
const paidAt = "2026-12-24T10:15:30.123456+00:00";
const cursorId = "0f8fad5b-d9cb-469f-a165-70867728950e";
const before: BoardCursor = { dir: "before", paidAt, id: cursorId };
const after: BoardCursor = { dir: "after", paidAt, id: cursorId };

/** A paid order row as PostgREST returns it; `n` sets its id and time. */
function row(n: number) {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    created_at: "2026-12-24T09:00:00+00:00",
    paid_at: `2026-12-24T10:${String(n).padStart(2, "0")}:00+00:00`,
    customer_name: `Customer ${n}`,
    customer_phone: "9876543210",
    total_paise: 4000,
    deliveries: {
      status: "placed",
      address: "12, 2nd Cross, Vidyanagar, Hubballi",
      updated_at: "2026-12-24T10:00:00+00:00",
    },
    payments: { refund_reason: null },
    order_items: [],
  };
}
const rows = (from: number, to: number) => {
  const out = [];
  for (let n = from; n >= to; n--) out.push(row(n));
  return out;
};
/** The page's own query: rows, from orders. */
const rowsQuery = (queries: { head: boolean; calls: Call[] }[]) =>
  queries.find((q) => !q.head && has(q.calls, "from", "orders"))!.calls;
const waitingQuery = (queries: { head: boolean; calls: Call[] }[]) =>
  queries.find((q) => has(q.calls, "from", "deliveries"))!.calls;

/** A delivery row with its order inside, as the waiting read returns it. */
function waitingRow(n: number) {
  const { deliveries, ...order } = row(n);
  return { ...deliveries, orders: order };
}

/**
 * Answers the page's rows with `page`, and the read of orders still "New"
 * (from deliveries) with `waiting`: none, unless a test says otherwise.
 */
const pageRows =
  (page: Answer, waiting: Answer = { data: [] }) =>
  (calls: Call[]) =>
    has(calls, "from", "deliveries") ? waiting : page;

describe("fetchPaidPage", () => {
  it("page 1: the newest paid, its count the total, and the refunded count", async () => {
    const { client, queries } = fakeClient({
      rows: pageRows({ data: rows(40, 31), count: 34 }),
      head: (calls) => ({ count: has(calls, "from", "payments") ? 2 : -1 }),
    });
    const page = await fetchPaidPage(client, shopId, null);

    // The rows (with the total), the refunded count and the waiting orders;
    // no total of its own.
    expect(queries).toHaveLength(3);
    const refunded = queries.find((q) => has(q.calls, "from", "payments"))!;
    expect(refunded.head).toBe(true);
    expect(has(refunded.calls, "not", "refund_reason", "is", null)).toBe(true);
    expect(has(refunded.calls, "eq", "orders.shop_id", shopId)).toBe(true);
    expect(has(refunded.calls, "not", "orders.paid_at", "is", null)).toBe(true);
    expect(page.refunded).toBe(2);
    const calls = rowsQuery(queries);
    expect(has(calls, "eq", "shop_id", shopId)).toBe(true);
    // The index is partial: the query must repeat its condition.
    expect(has(calls, "not", "paid_at", "is", null)).toBe(true);
    expect(calls).toContainEqual(["order", ["paid_at", { ascending: false }]]);
    expect(calls).toContainEqual(["order", ["id", { ascending: false }]]);
    expect(has(calls, "limit", 10)).toBe(true);
    // Keyset, not offset: no range and no cursor filter on page 1.
    expect(has(calls, "range")).toBe(false);
    expect(has(calls, "or")).toBe(false);
    expect(page).toMatchObject({
      total: 34,
      first: 1,
      hasNewer: false,
      hasOlder: true,
      atTop: false,
    });
    expect(page.orders.map((o) => o.customer.name)[0]).toBe("Customer 40");
  });

  it("Next: orders paid before the cursor, with the total beside", async () => {
    const { client, queries } = fakeClient({
      rows: pageRows({ data: rows(30, 21), count: 14 }),
      head: () => ({ count: 34 }),
    });
    const page = await fetchPaidPage(client, shopId, before);

    const calls = rowsQuery(queries);
    expect(has(calls, "lte", "paid_at", paidAt)).toBe(true);
    expect(has(calls, "or", `paid_at.lt."${paidAt}",id.lt.${cursorId}`)).toBe(
      true,
    );
    const count = queries.find(
      (q) => q.head && has(q.calls, "from", "orders"),
    )!.calls;
    expect(has(count, "not", "paid_at", "is", null)).toBe(true);
    // Orders alone: no table joined into the count.
    expect(has(count, "select", "id")).toBe(true);
    expect(page).toMatchObject({
      total: 34,
      first: 21,
      hasNewer: true,
      hasOlder: true,
    });
  });

  it("Previous: reads upwards and turns the page round", async () => {
    const { client, queries } = fakeClient({
      // Ascending from the cursor: 21 first.
      rows: pageRows({ data: rows(30, 21).reverse(), count: 20 }),
      head: () => ({ count: 34 }),
    });
    const page = await fetchPaidPage(client, shopId, after);

    const calls = rowsQuery(queries);
    expect(has(calls, "gte", "paid_at", paidAt)).toBe(true);
    expect(calls).toContainEqual(["order", ["paid_at", { ascending: true }]]);
    // The tie-break turns round with it (board-read.model.test.ts walks
    // the pages to prove it).
    expect(calls).toContainEqual(["order", ["id", { ascending: true }]]);
    expect(page.orders[0]!.customer.name).toBe("Customer 30");
    expect(page).toMatchObject({ first: 11, hasNewer: true, atTop: false });
  });

  it("Previous at the newest orders is page 1, the live one", async () => {
    const { client } = fakeClient({
      rows: pageRows({ data: rows(40, 34).reverse(), count: 7 }),
      head: () => ({ count: 34 }),
    });
    const page = await fetchPaidPage(client, shopId, after);
    expect(page).toMatchObject({ atTop: true, hasNewer: false });
  });

  it("past the oldest order: an empty page with nothing older", async () => {
    const { client } = fakeClient({
      rows: pageRows({ data: [], count: 0 }),
      head: () => ({ count: 34 }),
    });
    expect(await fetchPaidPage(client, shopId, before)).toMatchObject({
      orders: [],
      total: 34,
      hasOlder: false,
    });
  });

  it("doesn't ask for the customer's email", async () => {
    const { client, queries } = fakeClient({
      rows: pageRows({ data: [], count: 0 }),
      head: () => ({ count: 0 }),
    });
    await fetchPaidPage(client, shopId, null);
    const select = rowsQuery(queries).find(([m]) => m === "select")!;
    expect(select[1][0]).toContain("paid_at");
    // Why a payment was refunded, for the row's note; not an inner join, so
    // an order is never dropped for its payment.
    expect(select[1][0]).toContain("payments(refund_reason)");
    // No inner join at all: the page's own count stays a count of orders,
    // answered from the index.
    expect(select[1][0]).not.toContain("!inner");
    expect(select[1][0]).not.toContain("email");
  });

  it("ties every request to the signal it's given", async () => {
    const { client, queries } = fakeClient({
      rows: pageRows({ data: [], count: 0 }),
      head: () => ({ count: 0 }),
    });
    const { signal } = new AbortController();
    await fetchPaidPage(client, shopId, before, signal);
    // A later page: the rows, the total, the refunded count.
    expect(queries).toHaveLength(3);
    await fetchPaidPage(client, shopId, null, signal);
    // Page 1: the rows, the refunded count, the orders still "New".
    expect(queries).toHaveLength(6);
    for (const query of queries)
      expect(has(query.calls, "abortSignal", signal)).toBe(true);
  });

  it("reports a failed read by its code only", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "57014", message: "Customer 3…" } }),
      head: () => ({ count: 0 }),
    });
    await expect(fetchPaidPage(client, shopId, null)).rejects.toThrow(
      "orders read failed (57014)",
    );
  });

  it("says the session ended when signed out, though the count fails too", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "42501" } }),
      head: () => ({ error: { message: "" } }),
      signedIn: false,
    });
    await expect(fetchPaidPage(client, shopId, before)).rejects.toBeInstanceOf(
      SessionEnded,
    );
  });

  it.each(["42501", "PGRST301", "PGRST303"])(
    "says the session ended when a read is refused (%s) and nobody is signed in",
    async (code) => {
      const { client } = fakeClient({
        rows: () => ({ error: { code } }),
        head: () => ({ count: 0 }),
        signedIn: false,
      });
      await expect(fetchPaidPage(client, shopId, null)).rejects.toBeInstanceOf(
        SessionEnded,
      );
    },
  );

  // Renewing the session failed for a passing reason (the network): that
  // isn't "signed out", and must stay a failure the board retries.
  it("doesn't call it the session's end when the session can't be read", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "42501" } }),
      head: () => ({ count: 0 }),
      signedIn: "unknown",
    });
    await expect(fetchPaidPage(client, shopId, null)).rejects.toThrow(
      "orders read failed (42501)",
    );
  });

  it("doesn't blame the session for other failures while signed out", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "57014" } }),
      head: () => ({ count: 0 }),
      signedIn: false,
    });
    await expect(fetchPaidPage(client, shopId, null)).rejects.toThrow(
      "orders read failed (57014)",
    );
  });

  it("still reports a failed count when the rows were read", async () => {
    const { client } = fakeClient({
      rows: pageRows({ data: [], count: 0 }),
      head: () => ({ error: { code: "57014" } }),
    });
    await expect(fetchPaidPage(client, shopId, before)).rejects.toThrow(
      "orders count failed (57014)",
    );
  });
});

describe("fetchPaidPage's orders still New", () => {
  it("reads them from the deliveries side, longest waiting first", async () => {
    const { client, queries } = fakeClient({
      rows: pageRows(
        { data: rows(40, 31), count: 34 },
        { data: [waitingRow(3), waitingRow(38)] },
      ),
      head: () => ({ count: 0 }),
    });
    const page = await fetchPaidPage(client, shopId, null);

    const calls = waitingQuery(queries);
    expect(has(calls, "eq", "shop_id", shopId)).toBe(true);
    // The index is partial (status = 'placed'): the query must say so.
    expect(has(calls, "eq", "status", "placed")).toBe(true);
    // Paid only: an unpaid checkout has a 'placed' delivery too.
    expect(has(calls, "not", "orders.paid_at", "is", null)).toBe(true);
    const select = calls.find(([m]) => m === "select")![1][0];
    expect(select).toContain("orders!inner(");
    expect(select).not.toContain("email");
    // The index's own order, so the scan stops at the limit.
    const order = calls.filter(([m]) => m === "order");
    expect(order).toEqual([
      ["order", ["updated_at", { ascending: true }]],
      ["order", ["order_id", { ascending: true }]],
    ]);
    expect(has(calls, "limit", WAITING_READ)).toBe(true);

    expect(page.waiting.map((o) => o.customer.name)).toEqual([
      "Customer 3",
      "Customer 38",
    ]);
    expect(page.waiting[0]).toMatchObject({ status: "placed", refund: null });
  });

  it("leaves them to page 1: a later page doesn't read them", async () => {
    const { client, queries } = fakeClient({
      rows: pageRows(
        { data: rows(30, 21), count: 14 },
        { data: [waitingRow(3)] },
      ),
      head: () => ({ count: 34 }),
    });
    const page = await fetchPaidPage(client, shopId, before);
    expect(queries.some((q) => has(q.calls, "from", "deliveries"))).toBe(false);
    expect(page.waiting).toEqual([]);
  });

  it("reports its failure by its code after a good read", async () => {
    const { client } = fakeClient({
      rows: pageRows(
        { data: rows(40, 31), count: 34 },
        { error: { code: "57014", message: "Customer 3…" } },
      ),
      head: () => ({ count: 0 }),
    });
    await expect(fetchPaidPage(client, shopId, null)).rejects.toThrow(
      "waiting orders read failed (57014)",
    );
  });
});

describe("fetchPaidPage's refunded count", () => {
  it("reports its failure by its code after a good read", async () => {
    const { client } = fakeClient({
      rows: pageRows({ data: [], count: 0 }),
      head: (calls) =>
        has(calls, "from", "payments")
          ? { error: { code: "57014" } }
          : { count: 0 },
    });
    await expect(fetchPaidPage(client, shopId, null)).rejects.toThrow(
      "refunds count failed (57014)",
    );
  });
});

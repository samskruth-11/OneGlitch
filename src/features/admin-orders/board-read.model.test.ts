// fetchPaidPage against an in-memory model of PostgREST: it reads the very
// calls the read makes (eq, not, lte/gte, or, order, limit, count) and
// answers them over a list of orders where many share one paid time. Then
// Next and Previous are walked end to end: the pages must tile the list,
// newest paid first, with no order missing or shown twice. A read that
// orders the tie-break the wrong way, or drops the bound or the `or`, fails.
import { describe, expect, it } from "vitest";
import { type Call, fakeClient } from "@/lib/supabase/fake-client";
import { type BoardCursor, newerCursor, olderCursor } from "./board-cursor";
import { fetchPaidPage } from "./board-read";

type Row = { id: string; paid_at: string };

const shopId = "11111111-1111-4111-8111-111111111111";

/** 37 paid orders in clumps of up to 5 sharing one paid time. */
const rows: Row[] = Array.from({ length: 37 }, (_, i) => ({
  // Ids out of step with the times, so the tie-break really decides.
  id: `00000000-0000-4000-8000-${String((i * 7919) % 1000).padStart(12, "0")}`,
  paid_at: `2026-12-24T10:${String(Math.floor(i / 5)).padStart(2, "0")}:00+00:00`,
}));

/** `paid_at desc, id desc`: the board's order. */
const newestFirst = [...rows].sort((a, b) =>
  a.paid_at !== b.paid_at
    ? Date.parse(b.paid_at) - Date.parse(a.paid_at)
    : a.id < b.id
      ? 1
      : -1,
);

/** The row as PostgREST would embed it, enough for toAdminOrder. */
const asRow = (r: Row) => ({
  ...r,
  created_at: r.paid_at,
  customer_name: "Asha Rao",
  customer_phone: "9876543210",
  total_paise: 4000,
  deliveries: { status: "placed", address: "Hubballi", updated_at: r.paid_at },
  payments: { refund_reason: null },
  order_items: [],
});

/** Postgres's comparison: times as instants, uuids byte by byte (hex text). */
function cmp(column: keyof Row, a: string, b: string, op: string) {
  const [l, r] = column === "paid_at" ? [Date.parse(a), Date.parse(b)] : [a, b];
  return op === "lt"
    ? l < r
    : op === "gt"
      ? l > r
      : op === "lte"
        ? l <= r
        : l >= r;
}

/** The calls of one query, answered over `rows` as PostgREST would. */
function answer(calls: Call[]) {
  let out = rows.filter(() => true);
  let order: { column: keyof Row; ascending: boolean }[] = [];
  let limit = Infinity;
  for (const [method, args] of calls) {
    const [column, value] = args as [keyof Row, string];
    if (method === "eq") expect([column, value]).toEqual(["shop_id", shopId]);
    if (method === "not") expect(args).toEqual(["paid_at", "is", null]);
    if (["lt", "gt", "lte", "gte"].includes(method))
      out = out.filter((r) => cmp(column, r[column], value, method));
    if (method === "or") {
      // The keyset's tie rule: `paid_at.<op>."t",id.<op>.<id>`.
      const m = /^paid_at\.(lt|gt)\."([^"]+)",id\.(lt|gt)\.(.+)$/.exec(
        args[0] as string,
      );
      expect(m).not.toBeNull();
      const [, op1, t, op2, id] = m!;
      out = out.filter(
        (r) =>
          cmp("paid_at", r.paid_at, t!, op1!) || cmp("id", r.id, id!, op2!),
      );
    }
    if (method === "order") {
      const options = args[1] as { ascending: boolean };
      order = [...order, { column, ascending: options.ascending }];
    }
    if (method === "limit") limit = args[0] as number;
  }
  const count = out.length;
  out.sort((a, b) => {
    for (const { column, ascending } of order) {
      if (a[column] === b[column]) continue;
      const before = cmp(column, a[column], b[column], "lt");
      return before === ascending ? -1 : 1;
    }
    return 0;
  });
  return { data: out.slice(0, limit).map(asRow), count };
}

// The refunded count reads payments: none of the model's orders were. The
// orders still "New" are read from deliveries, and aren't paged: none here.
const client = fakeClient({
  rows: (calls) =>
    calls[0]![1][0] === "deliveries" ? { data: [] } : answer(calls),
  head: (calls) =>
    calls[0]![1][0] === "payments" ? { count: 0 } : answer(calls),
}).client;
const read = (cursor: BoardCursor | null) =>
  fetchPaidPage(client, shopId, cursor);

describe("fetchPaidPage over a model of PostgREST, with ties", () => {
  it("Next from page 1 tiles the whole list, newest paid first", async () => {
    const seen: string[] = [];
    let page = await read(null);
    for (;;) {
      expect(page.first).toBe(seen.length + 1);
      seen.push(...page.orders.map((o) => o.id));
      if (!page.hasOlder) break;
      page = await read(olderCursor(page.orders));
    }
    expect(seen).toEqual(newestFirst.map((r) => r.id));
    expect(page.total).toBe(37);
  });

  it("Previous from the oldest page tiles it back, until page 1", async () => {
    // Walk to the oldest page first.
    let page = await read(null);
    while (page.hasOlder) page = await read(olderCursor(page.orders));
    const pages = [page.orders.map((o) => o.id)];
    for (;;) {
      const cursor = newerCursor(page.orders);
      const previous = await read(cursor);
      if (previous.atTop) {
        // Page 1 takes over: its rows plus what was walked is everything.
        pages.unshift((await read(null)).orders.map((o) => o.id));
        break;
      }
      pages.unshift(previous.orders.map((o) => o.id));
      page = previous;
    }
    const walked = pages.flat();
    // No repeats (a Set alone would hide one), nothing missing, newest
    // paid first.
    expect(walked).toHaveLength(37);
    expect(new Set(walked).size).toBe(37);
    expect([...new Set(walked)]).toEqual(newestFirst.map((r) => r.id));
  });

  it("a page inside a clump of equal paid times continues it exactly", async () => {
    // Page 2 starts after the 10th order: in the middle of a clump.
    const page1 = await read(null);
    const page2 = await read(olderCursor(page1.orders));
    expect(page2.orders.map((o) => o.id)).toEqual(
      newestFirst.slice(10, 20).map((r) => r.id),
    );
    // And Previous from page 3 is exactly page 2.
    const page3 = await read(olderCursor(page2.orders));
    const back = await read(newerCursor(page3.orders));
    expect(back.orders.map((o) => o.id)).toEqual(page2.orders.map((o) => o.id));
  });
});

import { describe, expect, it } from "vitest";
import {
  type BoardCursor,
  cursorKey,
  cursorSearch,
  firstPosition,
  keysetFilter,
  newerCursor,
  olderCursor,
  pageEdges,
  pageTargets,
  parseCursor,
  showingRange,
} from "./board-cursor";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
const paidAt = "2026-12-24T10:15:30.123456+00:00";
const before: BoardCursor = { dir: "before", paidAt, id };
const after: BoardCursor = { dir: "after", paidAt, id };

describe("parseCursor", () => {
  it("reads a paid time and an id", () => {
    expect(parseCursor(`${paidAt}_${id}`, null)).toEqual(before);
    expect(parseCursor(undefined, `${paidAt}_${id}`)).toEqual(after);
    expect(parseCursor([`${paidAt}_${id}`, "x"], null)).toEqual(before);
  });

  it("takes a time without fractions, or in UTC with Z", () => {
    expect(parseCursor(`2026-12-24T10:15:30+05:30_${id}`, null)?.paidAt).toBe(
      "2026-12-24T10:15:30+05:30",
    );
    expect(parseCursor(`2026-12-24T10:15:30Z_${id}`, null)?.paidAt).toBe(
      "2026-12-24T10:15:30Z",
    );
  });

  it("prefers before when a hand-edited link has both", () => {
    expect(parseCursor(`${paidAt}_${id}`, `${paidAt}_${id}`)?.dir).toBe(
      "before",
    );
  });

  it("falls back to page 1 for anything else", () => {
    for (const value of [
      undefined,
      null,
      "",
      id,
      paidAt,
      `${paidAt}_not-a-uuid`,
      `yesterday_${id}`,
      `2026-12-24_${id}`,
      `${paidAt}"),id.gt.(0_${id}`,
      `${paidAt}_${id}_${id}`,
      `${"9".repeat(80)}_${id}`,
      [],
    ]) {
      expect(parseCursor(value, value)).toBeNull();
    }
  });
});

describe("cursorSearch", () => {
  it("writes the cursor and drops the other direction and the old page", () => {
    const search = cursorSearch(before, `after=x&page=3&tab=a`);
    const params = new URLSearchParams(search);
    expect(params.get("before")).toBe(`${paidAt}_${id}`);
    expect(params.has("after")).toBe(false);
    expect(params.has("page")).toBe(false);
    expect(params.get("tab")).toBe("a");
  });

  it("round-trips through the URL", () => {
    const params = new URLSearchParams(cursorSearch(after));
    expect(parseCursor(params.get("before"), params.get("after"))).toEqual(
      after,
    );
  });

  it("gives page 1 a clean URL", () => {
    expect(cursorSearch(null, `before=${paidAt}_${id}`)).toBe("");
    expect(cursorSearch(null, "page=2&tab=a")).toBe("?tab=a");
  });
});

describe("cursorKey", () => {
  it("names each page once", () => {
    expect(cursorKey(null)).toBe("newest");
    expect(cursorKey(before)).not.toBe(cursorKey(after));
  });
});

describe("olderCursor and newerCursor", () => {
  const orders = [
    { id: "a", paidAt: "2026-12-24T10:00:02+00:00" },
    { id: "b", paidAt: "2026-12-24T10:00:01+00:00" },
  ];

  it("point past the page's last and first orders", () => {
    expect(olderCursor(orders)).toEqual({
      dir: "before",
      paidAt: "2026-12-24T10:00:01+00:00",
      id: "b",
    });
    expect(newerCursor(orders)).toEqual({
      dir: "after",
      paidAt: "2026-12-24T10:00:02+00:00",
      id: "a",
    });
  });

  it("are null for an empty page, or an order with no paid time", () => {
    expect(olderCursor([])).toBeNull();
    expect(newerCursor([{ id: "a", paidAt: null }])).toBeNull();
  });
});

describe("keysetFilter", () => {
  it("bounds the paid time and settles ties by id", () => {
    expect(keysetFilter(before)).toEqual({
      bound: { op: "lte", value: paidAt },
      or: `paid_at.lt."${paidAt}",id.lt.${id}`,
    });
    expect(keysetFilter(after)).toEqual({
      bound: { op: "gte", value: paidAt },
      or: `paid_at.gt."${paidAt}",id.gt.${id}`,
    });
  });
});

describe("firstPosition and showingRange", () => {
  it("page 1 starts at the first order", () => {
    expect(firstPosition(null, { total: 34, beyond: 34, rows: 10 })).toBe(1);
  });

  it("before a cursor, every order not older comes first", () => {
    // 34 paid, 14 older than the cursor: the page shows 21st–30th.
    const first = firstPosition(before, { total: 34, beyond: 14, rows: 10 });
    expect(first).toBe(21);
    expect(showingRange(first, 10, 34)).toEqual({ first: 21, last: 30 });
  });

  it("after a cursor, the page is the closest of the newer orders", () => {
    // 20 newer than the cursor: the page is the 11th–20th.
    const first = firstPosition(after, { total: 34, beyond: 20, rows: 10 });
    expect(first).toBe(11);
  });

  it("stays within the list when the counts disagree by one", () => {
    expect(firstPosition(before, { total: 34, beyond: 35, rows: 0 })).toBe(1);
    expect(firstPosition(after, { total: 0, beyond: 0, rows: 0 })).toBe(1);
    expect(showingRange(34, 10, 34)).toEqual({ first: 34, last: 34 });
  });

  it("shows nothing for an empty page", () => {
    expect(showingRange(1, 0, 0)).toBeNull();
    expect(showingRange(21, 0, 34)).toBeNull();
  });
});

describe("pageEdges", () => {
  it("page 1 has no newer page, and an older one if more remain", () => {
    expect(pageEdges(null, { beyond: 34, rows: 10 })).toEqual({
      hasNewer: false,
      hasOlder: true,
    });
    expect(pageEdges(null, { beyond: 10, rows: 10 })).toEqual({
      hasNewer: false,
      hasOlder: false,
    });
  });

  it("a page before a cursor always has a newer one", () => {
    expect(pageEdges(before, { beyond: 4, rows: 4 })).toEqual({
      hasNewer: true,
      hasOlder: false,
    });
  });

  it("a page after a cursor always has an older one", () => {
    expect(pageEdges(after, { beyond: 25, rows: 10 })).toEqual({
      hasNewer: true,
      hasOlder: true,
    });
  });
});

describe("pageTargets", () => {
  const orders = [
    { id: "a", paidAt: "2026-12-24T10:00:02+00:00" },
    { id: "b", paidAt: "2026-12-24T10:00:01+00:00" },
  ];
  const edges = { hasNewer: true, hasOlder: true };

  it("Next goes past the last order, Previous past the first", () => {
    expect(pageTargets({ orders, first: 31, ...edges })).toEqual({
      newer: { to: newerCursor(orders) },
      older: { to: olderCursor(orders) },
    });
  });

  it("Previous from page 2 is page 1 itself", () => {
    expect(pageTargets({ orders, first: 11, ...edges }).newer).toEqual({
      to: null,
    });
    expect(pageTargets({ orders, first: 12, ...edges }).newer).toEqual({
      to: newerCursor(orders),
    });
  });

  it("is null at either end", () => {
    expect(
      pageTargets({ orders, first: 1, hasNewer: false, hasOlder: false }),
    ).toEqual({ newer: null, older: null });
  });

  it("an empty page past the oldest offers only the newest", () => {
    expect(
      pageTargets({ orders: [], first: 34, hasNewer: true, hasOlder: false }),
    ).toEqual({ newer: { to: null }, older: null });
  });
});

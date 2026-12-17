import { describe, expect, it } from "vitest";
import {
  PAGE_SIZE,
  anchorFor,
  pageCount,
  pageItems,
  pageRows,
  pageSearch,
  parsePage,
  showingRange,
} from "./order-pages";

describe("parsePage", () => {
  it("reads a whole page number from 1", () => {
    expect(parsePage("1")).toBe(1);
    expect(parsePage("3")).toBe(3);
    expect(parsePage("1001")).toBe(1001);
    expect(parsePage(["4", "9"])).toBe(4);
  });

  it("falls back to page 1 for anything else", () => {
    for (const value of [
      undefined,
      null,
      "",
      "0",
      "-2",
      "2.5",
      " 3",
      "abc",
      "03",
      "1e3",
      "99999999999",
      [],
    ]) {
      expect(parsePage(value)).toBe(1);
    }
  });
});

describe("pageCount", () => {
  it("rounds up, and an empty board still has a page", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(1)).toBe(1);
    expect(pageCount(PAGE_SIZE)).toBe(1);
    expect(pageCount(PAGE_SIZE + 1)).toBe(2);
    expect(pageCount(10_003)).toBe(1001);
  });
});

describe("pageRows", () => {
  it("is 0-based and inclusive, as range() wants", () => {
    expect(pageRows(1)).toEqual({ from: 0, to: 9 });
    expect(pageRows(3)).toEqual({ from: 20, to: 29 });
  });
});

describe("showingRange", () => {
  it("numbers the first and last order on the page", () => {
    expect(showingRange(1, 10_003)).toEqual({ first: 1, last: 10 });
    expect(showingRange(3, 10_003)).toEqual({ first: 21, last: 30 });
  });

  it("ends a short last page at the total", () => {
    expect(showingRange(1001, 10_003)).toEqual({ first: 10_001, last: 10_003 });
    expect(showingRange(1, 4)).toEqual({ first: 1, last: 4 });
  });

  it("is null for an empty board or a page past the end", () => {
    expect(showingRange(1, 0)).toBeNull();
    expect(showingRange(1002, 10_003)).toBeNull();
  });
});

describe("pageItems", () => {
  it("shows every page when there are few", () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(2, 4)).toEqual([1, 2, 3, 4]);
  });

  it("keeps the first, the last and the neighbours, with gaps", () => {
    expect(pageItems(6, 1001)).toEqual([1, "gap", 5, 6, 7, "gap", 1001]);
    expect(pageItems(1, 1001)).toEqual([1, 2, "gap", 1001]);
    expect(pageItems(1001, 1001)).toEqual([1, "gap", 1000, 1001]);
  });

  it("never hides a single page behind a gap", () => {
    expect(pageItems(4, 1001)).toEqual([1, 2, 3, 4, 5, "gap", 1001]);
    expect(pageItems(998, 1001)).toEqual([1, "gap", 997, 998, 999, 1000, 1001]);
  });

  it("widens with `around`", () => {
    expect(pageItems(6, 1001, 2)).toEqual([
      1,
      "gap",
      4,
      5,
      6,
      7,
      8,
      "gap",
      1001,
    ]);
  });

  it("ignores a current page past the end", () => {
    expect(pageItems(50, 3)).toEqual([1, 2, 3]);
  });
});

describe("anchorFor", () => {
  const opened = "2026-12-14T06:00:00Z";
  const newest = "2026-12-14T05:59:00Z";
  const pinned = "2026-12-14T05:00:00Z";

  it("keeps page 1 live", () => {
    expect(
      anchorFor(1, { page: 3, asOf: pinned, newestOnPage: null }, opened),
    ).toBeNull();
  });

  it("pins at the newest order page 1 showed when leaving it", () => {
    expect(
      anchorFor(2, { page: 1, asOf: null, newestOnPage: newest }, opened),
    ).toBe(newest);
  });

  it("keeps the pin between later pages", () => {
    expect(
      anchorFor(5, { page: 2, asOf: pinned, newestOnPage: newest }, opened),
    ).toBe(pinned);
  });

  it("uses the first read's time when there's no page 1 to pin to", () => {
    expect(
      anchorFor(4, { page: 1, asOf: null, newestOnPage: null }, opened),
    ).toBe(opened);
    expect(
      anchorFor(4, { page: 3, asOf: null, newestOnPage: newest }, opened),
    ).toBe(opened);
  });
});

describe("pageSearch", () => {
  it("sets the page and keeps other parameters", () => {
    expect(pageSearch(3)).toBe("?page=3");
    expect(pageSearch(4, "?page=3&x=1")).toBe("?page=4&x=1");
  });

  it("leaves page 1 out of the URL", () => {
    expect(pageSearch(1, "?page=3")).toBe("");
    expect(pageSearch(1, "?page=3&x=1")).toBe("?x=1");
  });
});

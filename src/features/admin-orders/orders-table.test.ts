import { describe, expect, it } from "vitest";
import { ariaRowCount, ariaRowIndex, placedTime } from "./orders-table";

describe("row counts for screen readers", () => {
  it("counts every order plus the header row", () => {
    expect(ariaRowCount(10_003)).toBe(10_004);
    expect(ariaRowCount(0)).toBe(1);
  });

  it("numbers rows over the whole list (the header is row 1)", () => {
    expect(ariaRowIndex(0, 0)).toBe(2);
    // Page 3 starts at order 20 (0-based): its first row is row 22.
    expect(ariaRowIndex(20, 0)).toBe(22);
    expect(ariaRowIndex(20, 9)).toBe(31);
  });
});

describe("placedTime", () => {
  const now = new Date("2026-12-13T09:00:00Z");

  it("leaves the year out for this year's orders, in IST", () => {
    // 00:23 UTC is 5:53 am in India.
    expect(placedTime("2026-12-13T00:23:00Z", "en", now)).toBe(
      "13 Dec, 5:53 am",
    );
  });

  it("adds the year for older ones", () => {
    expect(placedTime("2025-12-31T09:30:00Z", "en", now)).toBe(
      "31 Dec 2025, 3:00 pm",
    );
  });

  it("goes by the year in India, not in UTC", () => {
    // 31 Dec 2025, 20:00 UTC is already 1 Jan 2026 in India.
    expect(placedTime("2025-12-31T20:00:00Z", "en", now)).toBe(
      "1 Jan, 1:30 am",
    );
  });
});

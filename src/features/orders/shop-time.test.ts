import { describe, expect, it } from "vitest";
import { shopTime } from "./shop-time";

// 13:04 UTC is 18:34 IST (UTC+5:30), whatever zone the test machine is in.
const placed = "2026-12-11T13:04:33+00:00";

describe("shopTime", () => {
  it("shows the time in IST, Indian style", () => {
    expect(shopTime(placed, "en")).toMatch(/^6:34\s?pm$/i);
  });

  it("puts the day before the month when asked for the day", () => {
    expect(shopTime(placed, "en", { withDay: true })).toMatch(
      /^11 Dec,? 6:34\s?pm$/i,
    );
  });

  it("moves to the next day in IST late in the UTC evening", () => {
    expect(shopTime("2026-12-11T19:00:00Z", "en", { withDay: true })).toMatch(
      /^12 Dec/,
    );
  });
});

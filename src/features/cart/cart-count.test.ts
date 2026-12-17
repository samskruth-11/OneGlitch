import { describe, expect, it } from "vitest";
import { BADGE_COUNT_MAX, badgeCount, itemsLabel } from "./cart-count";

describe("badgeCount", () => {
  it.each([
    [1, "1"],
    [9, "9"],
    [BADGE_COUNT_MAX, "99"],
    [BADGE_COUNT_MAX + 1, "99+"],
    [250, "99+"],
  ])("shows %i as %s", (count, shown) => {
    expect(badgeCount(count)).toBe(shown);
  });
});

describe("itemsLabel", () => {
  it("uses the singular for one item", () => {
    expect(itemsLabel(1)).toBe("1 item");
  });

  it("uses the plural otherwise, and is never capped", () => {
    expect(itemsLabel(2)).toBe("2 items");
    expect(itemsLabel(250)).toBe("250 items");
  });
});

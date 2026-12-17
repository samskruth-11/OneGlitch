import { describe, expect, it } from "vitest";
import { isPlainClick } from "./plain-click";

const click = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
};

describe("isPlainClick", () => {
  it("is a left click with no modifier key", () => {
    expect(isPlainClick(click)).toBe(true);
  });

  it.each([
    ["Ctrl", { ctrlKey: true }],
    ["Cmd", { metaKey: true }],
    ["Shift", { shiftKey: true }],
    ["Alt", { altKey: true }],
    ["the middle button", { button: 1 }],
  ])("isn't with %s (the browser's)", (_name, change) => {
    expect(isPlainClick({ ...click, ...change })).toBe(false);
  });
});

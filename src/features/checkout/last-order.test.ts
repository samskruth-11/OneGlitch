import { describe, expect, it } from "vitest";
import { lastOrderToken, saveLastOrder } from "./last-order";

const token = "0123456789abcdef0123456789abcdef";

/** A sessionStorage stand-in backed by a Map. */
function fakeStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => void items.set(name, value),
  };
}

const blocked = {
  getItem: () => {
    throw new DOMException("blocked", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("blocked", "SecurityError");
  },
};

describe("the last paid order, kept for the tab", () => {
  it("gives back the token saved for that shop, and only that shop", () => {
    const storage = fakeStorage();
    saveLastOrder("kesari-oven", token, storage);

    expect(lastOrderToken("kesari-oven", storage)).toBe(token);
    expect(lastOrderToken("mallige-flowers", storage)).toBeNull();
  });

  it("ignores a value that isn't an order token (it goes into a link)", () => {
    for (const junk of [
      "",
      "t1",
      `${token}/../../admin`,
      token.toUpperCase(),
    ]) {
      const storage = fakeStorage({ "thela-last-order:kesari-oven": junk });
      expect(lastOrderToken("kesari-oven", storage)).toBeNull();
    }
  });

  it("keeps nothing, and doesn't throw, when storage is blocked or absent", () => {
    expect(() => saveLastOrder("kesari-oven", token, blocked)).not.toThrow();
    expect(lastOrderToken("kesari-oven", blocked)).toBeNull();
    expect(() => saveLastOrder("kesari-oven", token, null)).not.toThrow();
    expect(lastOrderToken("kesari-oven", null)).toBeNull();
  });
});

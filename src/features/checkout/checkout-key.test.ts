import { afterEach, describe, expect, it } from "vitest";
import { checkoutKey, newCheckoutKey } from "./checkout-key";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("checkoutKey", () => {
  it("makes a random key once, then gives the same one back", () => {
    const first = checkoutKey("kesari-oven");
    expect(first).toMatch(UUID);
    expect(checkoutKey("kesari-oven")).toBe(first);
  });

  // Beside the cart, which is in localStorage too: a new tab, or a tab the
  // phone dropped while the shopper was in their UPI app, has the cart AND
  // the key, so the server can still find the order they may have paid for
  // (found in a code review, 15 Dec 2026). In sessionStorage the
  // key was lost and a second payment could start.
  it("keeps it in localStorage, so a new tab finds it", () => {
    const key = checkoutKey("kesari-oven");
    const saved = JSON.parse(
      localStorage.getItem("thela-checkout-key:kesari-oven") ?? "{}",
    );
    expect(saved.key).toBe(key);
    expect(sessionStorage.length).toBe(0);
  });

  it("keeps one key per shop", () => {
    expect(checkoutKey("kesari-oven")).not.toBe(checkoutKey("mallige-flowers"));
  });

  // The server decides how long an unpaid order can be picked up again; a
  // key that expired here would hide a paid order from it.
  it("doesn't expire by itself, however old the saved value is", () => {
    const key = "3b241101-e2bb-4255-8caf-4136c566a962";
    // As written before 15 Dec 2026 (with a time), and as written now.
    for (const saved of [{ key, at: 0 }, { key }]) {
      localStorage.setItem(
        "thela-checkout-key:kesari-oven",
        JSON.stringify(saved),
      );
      expect(checkoutKey("kesari-oven")).toBe(key);
    }
  });

  it("replaces a saved value it didn't write", () => {
    localStorage.setItem("thela-checkout-key:kesari-oven", "not json");
    expect(checkoutKey("kesari-oven")).toMatch(UUID);
  });

  // The server takes only a real UUID. A saved value that merely looks like
  // one (36 hyphens passed an older check) was sent on every try, refused
  // every time, and never replaced: that browser could never check out at
  // that shop again.
  it.each([
    ["36 hyphens", "-".repeat(36)],
    ["36 hex digits", "a".repeat(36)],
    ["hyphens in the wrong places", "3b241101e2bb42558caf4136c566a962----"],
  ])("replaces a saved key that isn't a real UUID (%s)", (_, damaged) => {
    localStorage.setItem(
      "thela-checkout-key:kesari-oven",
      JSON.stringify({ key: damaged }),
    );
    const key = checkoutKey("kesari-oven");
    expect(key).toMatch(UUID);
    // Replaced once, in storage too: the next read gives the same new key.
    expect(checkoutKey("kesari-oven")).toBe(key);
    expect(
      JSON.parse(localStorage.getItem("thela-checkout-key:kesari-oven") ?? "{}")
        .key,
    ).toBe(key);
  });

  it("still keeps one key for the page when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
    };
    const key = checkoutKey("tulasi-kirana", blocked);
    expect(key).toMatch(UUID);
    expect(checkoutKey("tulasi-kirana", blocked)).toBe(key);
  });

  // Storage that can be READ but not WRITTEN
  // (full, or a browser that allows reads only). Reading gave "no key", so
  // every tap made a new one: a retry after a lost answer became a second
  // order, the thing the key exists to stop.
  it("keeps one key for the page when storage reads but can't be written", () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    const key = checkoutKey("hasiru-santhe", full);
    expect(checkoutKey("hasiru-santhe", full)).toBe(key);
  });
});

describe("newCheckoutKey", () => {
  it("replaces the shop's key for the next try", () => {
    const old = checkoutKey("kesari-oven");
    const fresh = newCheckoutKey("kesari-oven");
    expect(fresh).not.toBe(old);
    expect(checkoutKey("kesari-oven")).toBe(fresh);
  });

  // The other half: the old key is still in storage because the new
  // one couldn't be written over it. The page must not go back to it: its
  // order is paid, or the server said it can't be reused.
  it("isn't undone by a write that failed: the old saved key stays retired", () => {
    const old = "11111111-1111-4111-8111-111111111111";
    const full = {
      getItem: () => JSON.stringify({ key: old }),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    const fresh = newCheckoutKey("nandi-dairy", full);
    expect(checkoutKey("nandi-dairy", full)).toBe(fresh);
  });

  // The review's case: a key only in memory used to win for ever over a
  // newer key another tab saved, so the two tabs sent two keys.
  it("follows a newer key another tab saved, while its own is only in memory", () => {
    const retired = "11111111-1111-4111-8111-111111111111";
    const theirs = "33333333-3333-4333-8333-333333333333";
    let stored = JSON.stringify({ key: retired });
    const readOnly = {
      getItem: () => stored,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    const mine = newCheckoutKey("bhoomi-organics", readOnly);
    expect(checkoutKey("bhoomi-organics", readOnly)).toBe(mine);

    stored = JSON.stringify({ key: theirs });
    expect(checkoutKey("bhoomi-organics", readOnly)).toBe(theirs);
    expect(checkoutKey("bhoomi-organics", readOnly)).toBe(theirs);
  });

  // The other half: writes working again used to change nothing; the key
  // stayed in memory until the next paid order.
  it("saves its key once storage takes writes again", () => {
    const saved = new Map<string, string>();
    let writable = false;
    const storage = {
      getItem: (name: string) => saved.get(name) ?? null,
      setItem: (name: string, value: string) => {
        if (!writable) throw new Error("QuotaExceededError");
        saved.set(name, value);
      },
    };
    const mine = newCheckoutKey("shree-stores", storage);
    expect(saved.size).toBe(0);

    writable = true;
    expect(checkoutKey("shree-stores", storage)).toBe(mine);
    expect(
      JSON.parse(saved.get("thela-checkout-key:shree-stores") ?? "{}").key,
    ).toBe(mine);
  });

  it("reads storage again once a key has been saved there", () => {
    const saved = new Map<string, string>();
    let writable = false;
    const storage = {
      getItem: (name: string) => saved.get(name) ?? null,
      setItem: (name: string, value: string) => {
        if (!writable) throw new Error("QuotaExceededError");
        saved.set(name, value);
      },
    };
    newCheckoutKey("gangavva-sweets", storage);
    writable = true;
    const kept = newCheckoutKey("gangavva-sweets", storage);
    // Another tab replaces it (after paying there): this page follows.
    const theirs = "22222222-2222-4222-8222-222222222222";
    saved.set(
      "thela-checkout-key:gangavva-sweets",
      JSON.stringify({ key: theirs }),
    );
    expect(kept).not.toBe(theirs);
    expect(checkoutKey("gangavva-sweets", storage)).toBe(theirs);
  });
});

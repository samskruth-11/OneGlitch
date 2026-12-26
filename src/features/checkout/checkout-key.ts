// The cart's key in the browser: one per shop, the same on every try and in
// every tab, so the server finds the cart's one open checkout (place_order,
// migration checkout_per_cart) instead of making a second, and so it can
// make sure an earlier order can't still be paid before replacing it
// (run-checkout.ts).
//
// Kept in localStorage ("thela-checkout-key:<shop>"), beside the cart it
// belongs to. It was in sessionStorage with a one-hour life until 15 Dec
// 2026; a code review found what that cost: the cart
// (localStorage) outlived its key. A shopper who approved a payment in
// their UPI app while the browser dropped the tab, or who came back in a
// new tab or after an hour, had the full cart and a NEW key, so the server
// saw a first-time checkout, never looked at the old order, and they paid
// twice. Now a cart and its key live and die together. A key holds no
// personal data.
//
// Lifetime, in order:
//   1. checkoutKey(shop) returns the saved key, or makes and saves one.
//   2. newCheckoutKey(shop) replaces it once the cart's order is paid (the
//      cart is then emptied, or its paid items taken out). Nothing else
//      replaces it: a changed cart keeps its key, and the server replaces
//      the order behind it (since 24 Dec 2026; before, the page made a new
//      key itself, which could start a second order while the first was
//      still payable in another tab).
// There is no expiry here: the SERVER decides how long an unpaid order can
// be picked up again, and it always knows a paid one.
// If a key can't be SAVED (storage blocked in some private modes, full, or
// readable but not writable), it lives in this page's memory instead:
// double taps and lost answers are still covered, a refresh isn't. What
// decides is the write, not the read: storage that reads fine and refuses
// writes used to answer "no key" (or the old, retired key) on every tap,
// so each try got a different key and the server couldn't tell a retry
// from a new order. While a key is only in memory, each read:
//   - follows another tab: if storage now holds a key other than the one
//     this page retired, another tab saved it, and this page uses it too
//     (one key for the browser, as before the write failed);
//   - tries the write again, so a page whose storage works again saves its
//     key instead of keeping it in memory for ever.
// A second key can still exist for a while (two tabs whose writes both
// failed): the server's other rule, one open checkout per shop and phone
// number, is what keeps that from becoming two payments.

import { checkoutKeySchema } from "./checkout-schema";

const PREFIX = "thela-checkout-key:";

type KeyStorage = Pick<Storage, "getItem" | "setItem">;

/** The last key this page made for each shop. */
const inMemory = new Map<string, string>();
/**
 * Shops whose last key couldn't be saved: memory is the truth for them,
 * and storage held this (the key it replaced, or nothing) when it failed.
 */
const unsaved = new Map<string, string | null>();
const BLOCKED = Symbol("storage blocked");

export function checkoutKey(
  shop: string,
  storage: KeyStorage | null = localStorageOrNull(),
): string {
  const name = PREFIX + shop;
  const kept = inMemory.get(name);
  if (kept && unsaved.has(name)) {
    const stored = read(storage, name);
    // Another tab saved a newer key: one key for the browser again.
    if (typeof stored === "string" && stored !== unsaved.get(name)) {
      unsaved.delete(name);
      inMemory.set(name, stored);
      return stored;
    }
    // Storage may still hold the key this one replaced: don't go back to
    // it; save this one if storage takes writes again.
    if (stored !== BLOCKED && write(storage, name, kept)) unsaved.delete(name);
    return kept;
  }
  const fromStorage = read(storage, name);
  const saved = fromStorage === BLOCKED ? inMemory.get(name) : fromStorage;
  return saved ?? newCheckoutKey(shop, storage);
}

export function newCheckoutKey(
  shop: string,
  storage: KeyStorage | null = localStorageOrNull(),
): string {
  const name = PREFIX + shop;
  const before = read(storage, name);
  const key = crypto.randomUUID();
  inMemory.set(name, key);
  if (write(storage, name, key)) {
    unsaved.delete(name);
  } else {
    // Full or blocked: the in-memory copy is used until a write works.
    unsaved.set(name, typeof before === "string" ? before : null);
  }
  return key;
}

/** Saves a key; false if storage refuses (full, blocked, none). */
function write(storage: KeyStorage | null, name: string, key: string) {
  try {
    if (!storage) return false;
    storage.setItem(name, JSON.stringify({ key }));
    return true;
  } catch {
    return false;
  }
}

/**
 * The saved key; null if missing or not what we wrote; BLOCKED if storage
 * can't be read at all.
 */
function read(
  storage: KeyStorage | null,
  name: string,
): string | null | typeof BLOCKED {
  let text: string | null;
  try {
    if (!storage) return BLOCKED;
    text = storage.getItem(name);
  } catch {
    return BLOCKED;
  }
  try {
    const value: unknown = JSON.parse(text ?? "null");
    if (
      typeof value === "object" &&
      value !== null &&
      "key" in value &&
      typeof value.key === "string" &&
      // The server's own rule: a value it would refuse is treated as no
      // key, so the caller replaces it once instead of sending it forever.
      checkoutKeySchema.safeParse(value.key).success
    ) {
      return value.key;
    }
  } catch {
    // A value we didn't write: treated as no key.
  }
  return null;
}

/** localStorage, or null where reading it throws (blocked storage). */
function localStorageOrNull(): KeyStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

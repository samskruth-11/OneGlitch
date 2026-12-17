// The checkout key in the browser: one per shop, the same on every try, so
// the server can give back an order it already saved (create_order,
// migration checkout_key) instead of making a second one, and so it can
// ask whether that order was paid before a new one starts (run-checkout.ts).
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
//   2. newCheckoutKey(shop) replaces it: when the server says the old key's
//      order can't be reused and wasn't paid (checkout_key_reused), and
//      once an order is paid.
// There is no expiry here: the SERVER decides how long an unpaid order can
// be picked up again (an hour, at today's prices and stock; migration
// create_order_replay_rules), and it always knows a paid one.
// If a key can't be SAVED (storage blocked in some private modes, full, or
// readable but not writable), it lives in this page's memory instead:
// double taps and lost answers are still covered, a refresh isn't. What
// decides is the write, not the read: storage that reads fine and refuses
// writes used to answer "no key" (or the old, retired key) on every tap,
// so each try got a different key and the server couldn't tell a retry
// from a new order.

const PREFIX = "thela-checkout-key:";

type KeyStorage = Pick<Storage, "getItem" | "setItem">;

/** The last key this page made for each shop. */
const inMemory = new Map<string, string>();
/** Shops whose last key couldn't be saved: memory is the truth for them. */
const unsaved = new Set<string>();
const BLOCKED = Symbol("storage blocked");

export function checkoutKey(
  shop: string,
  storage: KeyStorage | null = localStorageOrNull(),
): string {
  const name = PREFIX + shop;
  // Storage may still hold the key this one replaced: don't go back to it.
  const kept = unsaved.has(name) ? inMemory.get(name) : undefined;
  if (kept) return kept;
  const fromStorage = read(storage, name);
  const saved = fromStorage === BLOCKED ? inMemory.get(name) : fromStorage;
  return saved ?? newCheckoutKey(shop, storage);
}

export function newCheckoutKey(
  shop: string,
  storage: KeyStorage | null = localStorageOrNull(),
): string {
  const name = PREFIX + shop;
  const key = crypto.randomUUID();
  inMemory.set(name, key);
  try {
    if (!storage) throw new Error("no storage");
    storage.setItem(name, JSON.stringify({ key }));
    unsaved.delete(name);
  } catch {
    // Full or blocked: the in-memory copy is used until a write works.
    unsaved.add(name);
  }
  return key;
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
      /^[0-9a-f-]{36}$/.test(value.key)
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

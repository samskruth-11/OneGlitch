// The shopper's last paid order at a shop, remembered for this tab, so the
// checkout can still lead to it after "Payment successful" has gone: a
// reload after paying showed "Your cart is empty" and nothing else, and the
// receipt email was the only way back to the order.
//
// What's kept: the order page's token, in sessionStorage
// ("thela-last-order:<shop>"). The token is what the receipt email's link
// carries; it opens that one order's page and nothing else. sessionStorage
// belongs to one tab and empties when the tab closes, so it's gone when
// the shopper is. If storage is blocked, nothing is kept and the link just
// doesn't show.

import { viewTokenSchema } from "@/features/orders/order-status";

/** sessionStorage key, followed by the shop's slug. */
export const LAST_ORDER_PREFIX = "thela-last-order:";

type TokenStorage = Pick<Storage, "getItem" | "setItem">;

export function saveLastOrder(
  shop: string,
  viewToken: string,
  storage: TokenStorage | null = sessionStorageOrNull(),
): void {
  try {
    storage?.setItem(LAST_ORDER_PREFIX + shop, viewToken);
  } catch {
    // Full or blocked: no link later, nothing else lost.
  }
}

/** The token saved for this shop, or null (none, blocked, not ours). */
export function lastOrderToken(
  shop: string,
  storage: TokenStorage | null = sessionStorageOrNull(),
): string | null {
  try {
    // Checked like any input: the value goes into a link.
    const token = viewTokenSchema.safeParse(
      storage?.getItem(LAST_ORDER_PREFIX + shop),
    );
    return token.success ? token.data : null;
  } catch {
    return null;
  }
}

/** sessionStorage, or null where there is none or reading it throws. */
function sessionStorageOrNull(): TokenStorage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

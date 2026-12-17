// How a cart count is shown: as a number on the badge and as words for
// screen readers. Pure functions, so the rules are tested without React.

/** Larger counts would widen the badge past the icon. */
export const BADGE_COUNT_MAX = 99;

/** The number on the badge: "3", or "99+" past the maximum. */
export function badgeCount(count: number): string {
  return count > BADGE_COUNT_MAX ? `${BADGE_COUNT_MAX}+` : String(count);
}

/** The full count in words, never capped: "1 item", "120 items". */
export function itemsLabel(count: number): string {
  return count === 1 ? "1 item" : `${count} items`;
}

/**
 * Money in the app is always an integer number of paise: 4550 means ₹45.50.
 * Shared by the Next.js app (through src/lib/money.ts) and the Supabase Edge
 * Functions (Deno), so a price looks the same on a page and in an email. No
 * imports, web-standard APIs only (Intl), so every runtime reads it.
 *
 * Why not rupees with decimals? Most decimals can't be stored exactly in a
 * JavaScript number (0.1 + 0.2 === 0.30000000000000004), so totals built from
 * rupee amounts can drift by a paisa. Whole numbers add up exactly. The
 * database stores paise too (`price_paise integer`), and rupees appear only
 * when a price is shown, through formatPaise().
 */

/** True for a whole, non-negative amount of paise that adds up safely. */
export function isPaise(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

// Built once and reused: creating an Intl formatter is the slow part.
// "en-IN" groups digits the Indian way (1,23,450, not 123,450).
const wholeRupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const rupeesAndPaise = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats paise for display: 4000 → "₹40", 4550 → "₹45.50",
 * 12345000 → "₹1,23,450". Whole amounts drop the ".00" to stay short on
 * small screens. Throws on anything that isn't valid paise, so a bug shows up
 * as an error instead of a wrong price.
 */
export function formatPaise(paise: number): string {
  if (!isPaise(paise)) {
    throw new RangeError(`Not a valid amount of paise: ${paise}`);
  }
  const rupees = paise / 100;
  return paise % 100 === 0
    ? wholeRupees.format(rupees)
    : rupeesAndPaise.format(rupees);
}

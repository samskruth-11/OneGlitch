// What a product may contain when an owner adds or edits one, in one place
// for both sides: the form checks it as the owner types, and the server
// action checks the same values again, because anything sent from a
// browser can be changed on the way.
//
// The browser sends what the owner typed (the price as text, "45.50");
// the server parses it with this schema and gets paise (4550). So the
// price conversion runs on the server too, never trusted from the browser.
//
// The limits match the database (migrations create_catalogue and
// member_products): a value that passes here is never refused there for
// its shape. Whether the slug is free and the category belongs to the shop
// is only known to the database; the server action turns those refusals
// into field messages.
import { z } from "zod";
import { SLUG_MAX, SLUG_PATTERN } from "@/features/catalog/slug";

/**
 * The lowest price: ₹1, Razorpay's smallest order (a 50-paise item alone
 * in a cart made an order nobody could pay for). The same rule
 * as the database's products_price_paise_check.
 */
export const MIN_PRICE_PAISE = 100;
/** The highest price the form takes: ₹1,00,000 (far above a shop's items). */
export const MAX_PRICE_PAISE = 1_00_000_00;

/**
 * A photo's path in the bucket: <shop-slug>/<name>.<image extension>,
 * lowercase. The same rule as the database's products_image_path_format.
 */
export const IMAGE_PATH_PATTERN =
  /^[a-z0-9]+(-[a-z0-9]+)*\/[a-z0-9]+(-[a-z0-9]+)*\.(avif|webp|jpg|jpeg|png)$/;

// The rupees part of a typed price: plain digits ("1200"), or digits with
// commas exactly where a thousands comma goes, Western ("1,200", "100,000")
// or Indian ("1,00,000"). Then an optional point and up to 2 decimals.
const RUPEES_PATTERN =
  /^₹?\s*(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.(\d{0,2}))?$/;
/** Seven digits of rupees: room above MAX_PRICE_PAISE, far inside a number. */
const MAX_RUPEE_DIGITS = 7;

/**
 * Rupees as an owner types them → paise, or null when it isn't a price.
 * "45" → 4500, "45.5" → 4550, "₹ 1,200.75" → 120075. A leading ₹ and the
 * spaces around the number are ignored; at most 2 decimals. Whole numbers
 * only, so no floating-point rounding is involved.
 *
 * A comma or space anywhere else makes it null, never a guess: "45,50"
 * used to lose its comma and become ₹4,550, a hundred times what the owner
 * meant, and shoppers would have been charged it. The form then says
 * "Enter a price like 45 or 45.50."
 */
export function parseRupees(typed: string): number | null {
  const match = RUPEES_PATTERN.exec(typed.trim());
  if (!match) return null;
  const rupees = match[1]!.replaceAll(",", "");
  if (rupees.length > MAX_RUPEE_DIGITS) return null;
  const paise = (match[2] ?? "").padEnd(2, "0");
  return Number(rupees) * 100 + Number(paise);
}

/** Paise → the text the price field starts with: 4000 → "40", 4550 → "45.50". */
export function paiseToRupeesText(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0
    ? String(rupees)
    : `${rupees}.${String(rest).padStart(2, "0")}`;
}

export const productSchema = z.object({
  /** The English name, the app's only language (DECISIONS 2026-12-13). */
  name: z
    .string()
    .trim()
    .min(1, { error: "Enter the product's name." })
    .max(100, { error: "Use at most 100 characters." }),
  price: z
    .string()
    .trim()
    .min(1, { error: "Enter the price." })
    .transform(parseRupees)
    .pipe(
      z
        .number({ error: "Enter a price like 45 or 45.50." })
        .int()
        .min(MIN_PRICE_PAISE, { error: "The price must be at least ₹1." })
        .max(MAX_PRICE_PAISE, { error: "The price can be at most ₹1,00,000." }),
    ),
  /** "" = no category (the select's first option). */
  categoryId: z
    .string()
    .transform((id) => (id === "" ? null : id))
    .pipe(z.uuid({ error: "Pick a category from the list." }).nullable()),
  inStock: z.boolean(),
  /** The product's name in its link: /store/<shop>/p/<slug>. */
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, { error: "Add the name used in the product's link." })
    .max(SLUG_MAX, { error: `Use at most ${SLUG_MAX} characters.` })
    .regex(SLUG_PATTERN, {
      error: "Use letters a–z, numbers and single hyphens, like ladi-pav-6.",
    }),
  /** Set by the photo field after an upload; null = no photo. */
  imagePath: z
    .string()
    .regex(IMAGE_PATH_PATTERN, { error: "Upload the photo again." })
    .nullable(),
});

/** The form's values as typed: what the browser sends. */
export type ProductInput = z.input<typeof productSchema>;
/** Checked values, price in paise: what the server writes. */
export type ProductValues = z.output<typeof productSchema>;
export type ProductField = keyof ProductInput;

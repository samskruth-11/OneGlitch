// What a checkout may contain, in one place for both sides: the form checks
// it as the shopper types, and the server action checks it again, because
// anything sent from a browser can be changed on the way.
//
// The browser sends who is ordering (name, phone, email), where it goes
// (four address fields), the shop, and product slugs with quantities: never
// a price or a total. The server reads today's prices from the database and
// works out the total itself.
//
// The address, in order:
//   1. The form and the server both check the four fields (addressFields).
//   2. Only the server's check (checkoutRequestSchema) then joins them into
//      one text (formatDeliveryAddress): what `deliveries.address` has
//      always held, so the database, the orders board and the receipt email
//      didn't change, and old orders read as before.
//   3. The payment-done screen joins the same checked fields with the same
//      function, so it shows exactly what was saved.
//
// The limits match the database's CHECKs (migration create_orders), so a
// value that passes here is never refused there.
import { z } from "zod";
import { MAX_QUANTITY } from "@/features/cart/quantity";
import { slugSchema } from "@/features/catalog/slug";

/** Most lines one order may have: far above a household shop's basket. */
export const MAX_ORDER_LINES = 50;

/**
 * An Indian mobile number as typed, reduced to its 10 digits: spaces,
 * hyphens and brackets go, then a leading +91, 91 or 0. "+91 98765-43210"
 * → "9876543210". Anything else is left as it is for the check to refuse.
 *
 * A limit no pattern can fix: a landline typed with its area code
 * ("0836 2345678", Hubballi) has the same digits as a mobile typed with a
 * leading 0, so it passes. The shop can still call it; it just can't get
 * an SMS.
 */
export function normalizeIndianMobile(typed: string): string {
  const digits = typed.replace(/[\s()-]/g, "");
  const match = /^(?:\+91|91|0)?([6-9][0-9]{9})$/.exec(digits);
  return match?.[1] ?? digits;
}

/** The most `deliveries.address` holds (its CHECK, migration create_orders). */
export const MAX_ADDRESS_LENGTH = 500;

/**
 * Characters nobody sees, which text pasted from a chat or a web page can
 * carry: control characters (the null character among them, which the
 * database refuses in any text) and format characters (zero-width space,
 * soft hyphen, byte-order mark, direction overrides). The zero-width joiner
 * and non-joiner stay: Indian scripts use them inside words to choose how
 * letters combine. Written with the `u` flag only (not `v`), so older
 * phone browsers can still read this file.
 */
const HIDDEN = /(?![\u200C\u200D])[\p{Cc}\p{Cf}]/gu;

/** Something a person can see: a letter, digit, punctuation or symbol. */
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/**
 * One line of a field: hidden characters taken out, any line break or run
 * of spaces made a single space (so an address field can never become two
 * lines of the joined address, formatDeliveryAddress), the ends trimmed.
 * Spaces first: line breaks are control characters too, and must become a
 * space, not vanish and join two words.
 */
const oneLine = (typed: string) =>
  typed.replace(/\s+/g, " ").replace(HIDDEN, "").replace(/ {2,}/g, " ").trim();

/** A line with nothing visible left (only joiners, say) counts as empty. */
const visibleOrEmpty = (line: string) => (VISIBLE.test(line) ? line : "");

/**
 * A one-line field that must be filled in. `missing` is the message when
 * it's blank, when it holds nothing visible, and when it isn't sent at all
 * (a page from before the address had separate fields), so either way the
 * answer can be read.
 */
function requiredLine(missing: string, max: number) {
  return z
    .string({ error: missing })
    .transform((typed) => visibleOrEmpty(oneLine(typed)))
    .pipe(
      z
        .string()
        .min(1, { error: missing })
        .max(max, { error: `Use at most ${max} characters.` }),
    );
}

/**
 * Where the order goes, for a shop that delivers locally in India: four
 * fields, no city or state (always the shop's own, so nobody types them and
 * we don't keep them; DECISIONS 2026-12-16).
 *
 * The lengths are chosen so the joined text always fits the database:
 * shortest 1 + 1 + 6 and two line breaks = 10; longest 100 + 150 +
 * "Landmark: " (10) + 100 + 6 and three line breaks = 369, under 500.
 * A test holds both numbers.
 */
export const addressFields = {
  /** Flat or house number and building. */
  house: requiredLine("Enter your flat or house number.", 100),
  /** Street and area. */
  street: requiredLine("Enter your street and area.", 150),
  /** Optional: left out or left blank both come out as "". */
  landmark: z
    .string()
    .transform((typed) => visibleOrEmpty(oneLine(typed)))
    .pipe(z.string().max(100, { error: "Use at most 100 characters." }))
    .default(""),
  /**
   * An Indian PIN code: 6 digits, the first never 0. Spaces and hidden
   * characters go first, so "580 021" (a common way to write one) and a
   * pasted code with a zero-width space in it pass. [0-9], not \d: only
   * these ten digits, whatever script the keyboard is in.
   */
  pinCode: z
    .string({ error: "Enter your PIN code." })
    .transform((typed) => typed.replace(/\s/g, "").replace(HIDDEN, ""))
    .pipe(
      z
        .string()
        .min(1, { error: "Enter your PIN code." })
        .regex(/^[1-9][0-9]{5}$/, {
          error: "Enter a 6-digit PIN code, like 580021.",
        }),
    ),
};

/** The four address fields once checked. */
export type DeliveryAddress = z.output<z.ZodObject<typeof addressFields>>;

/**
 * The one address text the database keeps (`deliveries.address`) and the
 * orders board, the receipt and the payment-done screen show: a line each,
 * the landmark named, the PIN code last.
 *
 *   12, Sai Residency
 *   2nd Cross, Vidyanagar
 *   Landmark: Near the bus stop
 *   580021
 *
 * Give it checked fields (addressFields): it joins, it doesn't check.
 */
export function formatDeliveryAddress(address: DeliveryAddress): string {
  const { house, street, landmark, pinCode } = address;
  return [house, street, landmark && `Landmark: ${landmark}`, pinCode]
    .filter(Boolean)
    .join("\n");
}

/** The form's fields: who is ordering and where it goes. */
export const customerSchema = z.object({
  /** One line, by the address fields' rule: nothing hidden, something visible. */
  name: requiredLine("Enter your name.", 100),
  phone: z
    .string()
    .transform(normalizeIndianMobile)
    .pipe(
      z.string().regex(/^[6-9][0-9]{9}$/, {
        error: "Enter a 10-digit Indian mobile number.",
      }),
    ),
  /**
   * For the receipt (required since 11 Dec 2026). At most 254
   * characters, the longest address email allows; the database's own check
   * (migration customer_email) is looser, so anything passing here fits.
   */
  email: z
    .string()
    .trim()
    .min(1, { error: "Enter your email address." })
    .max(254, { error: "Use at most 254 characters." })
    .pipe(
      z.email({
        error: "Check the email address: it should look like name@example.com.",
      }),
    ),
  ...addressFields,
});

/** The form's field names, in the form's order (name first, PIN code last). */
export const CUSTOMER_FIELDS = customerSchema.keyof().options;
export type CustomerField = (typeof CUSTOMER_FIELDS)[number];

/** A cart line: the product's database id (never its slug) and how many. */
const lineSchema = z.object({
  productId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
});

/**
 * The cart's key: one random id per shop and browser, kept until the
 * cart's order is paid, so the server finds the cart's open checkout on
 * every try, in every tab (place_order, migration checkout_per_cart). The
 * browser checks a saved key with this same rule (checkout-key.ts), so a
 * key the server would refuse is replaced there instead of being sent
 * again and again.
 */
export const checkoutKeySchema = z.uuid();

/** Everything the server action accepts: the form plus the cart. */
export const checkoutRequestSchema = z.object({
  checkoutKey: checkoutKeySchema,
  shop: slugSchema,
  /**
   * The form's fields, checked, then the four address fields joined into
   * the one text the database keeps. The join happens here, on the server's
   * side of the check, from fields that passed it: an `address` the browser
   * sends is dropped with every other unknown key, and a request without
   * the four fields (the old single box) fails the check.
   */
  customer: customerSchema.transform(
    ({ house, street, landmark, pinCode, ...who }) => ({
      ...who,
      address: formatDeliveryAddress({ house, street, landmark, pinCode }),
    }),
  ),
  lines: z
    .array(lineSchema)
    .min(1, { error: "Your cart is empty." })
    .max(MAX_ORDER_LINES)
    .refine(
      (lines) =>
        new Set(lines.map((line) => line.productId)).size === lines.length,
      { error: "A product is listed twice." },
    ),
  /**
   * The total on the Pay button, from the page's prices: only compared with
   * the order's own total, never used as an amount.
   */
  shownTotalPaise: z.number().int().min(0).max(2_147_483_647),
  /**
   * The quote the shopper was told about and tapped Pay again for: the id
   * of the order whose new total the server named (`total_changed`). Null
   * until then; the page drops it when the cart changes.
   */
  acceptedQuote: z.uuid().nullable(),
});

/** The form's values as typed (before trimming and phone clean-up). */
export type CustomerInput = z.input<typeof customerSchema>;
/** The form's values once checked: trimmed, phone reduced to 10 digits. */
export type Customer = z.output<typeof customerSchema>;
/** A checked request, as the server action uses it. */
export type CheckoutRequest = z.output<typeof checkoutRequestSchema>;

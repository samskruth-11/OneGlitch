// Reading the cart saved in the browser (localStorage). Anything there is
// untrusted: an older version of the app wrote it, another tab, or someone
// editing it by hand. So it's checked line by line with the same rules as
// the rest of the cart: a well-formed slug, a whole quantity from 1 to
// MAX_QUANTITY. A bad line is dropped, not the whole cart, so one broken
// entry can't empty a shopper's basket. Pure, so it's tested without a
// browser.
import { z } from "zod";
import { slugSchema } from "@/features/catalog/slug";
import type { CartLine, Carts } from "./cart";
import { MAX_QUANTITY } from "./quantity";

const lineSchema = z.object({
  slug: slugSchema,
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
});

/** The carts in saved data, keeping only well-formed shops and lines. */
export function parseSavedCarts(saved: unknown): Carts {
  const carts = z
    .object({ carts: z.record(z.string(), z.unknown()) })
    .safeParse(saved);
  if (!carts.success) return {};

  const result: Record<string, CartLine[]> = {};
  for (const [shop, lines] of Object.entries(carts.data.carts)) {
    if (!slugSchema.safeParse(shop).success || !Array.isArray(lines)) continue;
    const seen = new Set<string>();
    const valid = lines.flatMap((line) => {
      const parsed = lineSchema.safeParse(line);
      // A product listed twice keeps its first line.
      if (!parsed.success || seen.has(parsed.data.slug)) return [];
      seen.add(parsed.data.slug);
      return [parsed.data];
    });
    if (valid.length > 0) result[shop] = valid;
  }
  return result;
}

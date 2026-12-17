// Slugs: the URL names of shops, categories and products ("kesari-oven").
// A slug in a URL is input from anyone, so it's checked here, at the
// server boundary, before it reaches a database query or a cache key.
// The rule is the same CHECK the database puts on every slug column
// (migration create_catalogue): lowercase letters and digits in groups
// joined by single hyphens, at most 60 characters.
import { z } from "zod";

/** Longest slug a URL accepts (products' column allows 80; URLs use 60). */
export const SLUG_MAX = 60;
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const slugSchema = z.string().max(SLUG_MAX).regex(SLUG_PATTERN);

/** The slug if it's well formed, otherwise null (the page then 404s). */
export function parseSlug(value: unknown): string | null {
  const result = slugSchema.safeParse(value);
  return result.success ? result.data : null;
}

/**
 * A slug made from a name, for the admin's product form: "Ladi pav (6 pcs)"
 * → "ladi-pav-6-pcs", "Crème brûlée" → "creme-brulee". Accents are dropped,
 * "&" becomes "and", anything else that isn't a–z or 0–9 separates words.
 * Whole words only up to SLUG_MAX. A name with no Latin letters or digits
 * ("ಕೇಸರಿ") gives "", and the owner types the slug instead.
 */
export function slugify(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let slug = "";
  for (const word of words) {
    const longer = slug ? `${slug}-${word}` : word;
    if (longer.length > SLUG_MAX) break;
    slug = longer;
  }
  // A first word longer than the limit: cut it rather than give nothing.
  return slug || (words[0] ?? "").slice(0, SLUG_MAX);
}

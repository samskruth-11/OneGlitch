// A shop's catalogue as the storefront uses it: plain types and pure
// functions, so they're tested without a database.
//
// Names in the database are JSON with one key per language
// ({"en": "Ladi pav (6 pcs)", "kn": "..."}): the cached catalogue keeps
// every language, and the page picks one when it renders (localize). So one
// cache entry per shop serves every language.
import { z } from "zod";

/** Text in several languages; English is always there (a database CHECK). */
export const localizedTextSchema = z
  .record(z.string(), z.string())
  .refine((text) => typeof text.en === "string" && text.en.length > 0, {
    message: "needs an English value",
  });
export type LocalizedText = z.infer<typeof localizedTextSchema>;

/**
 * Text that may be missing in every language, English too: a product's
 * description is `{}` until the shop writes one (the database's default).
 */
export const optionalTextSchema = z.record(z.string(), z.string());
export type OptionalText = z.infer<typeof optionalTextSchema>;

export type Category = { slug: string; name: LocalizedText; sort: number };

export type CatalogueProduct = {
  /** The product's database id: what a cart and an order hold. */
  id: string;
  /** Its web address name (can change; never used to identify it in a cart). */
  slug: string;
  name: LocalizedText;
  description: OptionalText;
  pricePaise: number;
  inStock: boolean;
  imagePath: string | null;
  /** null when the product isn't in a category. */
  categorySlug: string | null;
};

export type Catalogue = {
  categories: Category[];
  products: CatalogueProduct[];
};

/** The text in this language, or English when it hasn't been translated. */
export function localize(text: LocalizedText, locale: string): string {
  return text[locale] || (text.en as string);
}

/**
 * Like localize, for text that may be missing: this language, else English,
 * else null (blank text counts as missing, so the page shows nothing).
 */
export function localizeOptional(
  text: OptionalText,
  locale: string,
): string | null {
  return text[locale]?.trim() || text.en?.trim() || null;
}

/**
 * Shelf order: categories in the shop's chosen order (`sort`), products
 * without a category last, and by slug inside each group, so the grid is
 * the same on every render.
 */
export function sortProducts(
  products: readonly CatalogueProduct[],
  categories: readonly Category[],
): CatalogueProduct[] {
  const rank = new Map(categories.map((c) => [c.slug, c.sort]));
  const rankOf = (p: CatalogueProduct) =>
    (p.categorySlug === null ? undefined : rank.get(p.categorySlug)) ??
    Number.MAX_SAFE_INTEGER;
  return [...products].sort(
    (a, b) => rankOf(a) - rankOf(b) || a.slug.localeCompare(b.slug),
  );
}

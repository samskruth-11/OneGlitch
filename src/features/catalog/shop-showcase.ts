// The landing page's shop rows: each shop with its categories (as the line
// that says what it sells) and a few product photos. Plain types and pure
// functions, so they're tested without a database; the cached query is in
// server/shop-showcase.ts.
import { z } from "zod";
import { localizedTextSchema, type LocalizedText } from "./catalogue";
import { slugSchema } from "./slug";

/** Photos per shop row: enough to show what it sells, few enough to load fast. */
export const SHOWCASE_PHOTOS = 3;

export type ShowcasePhoto = {
  slug: string;
  name: LocalizedText;
  imagePath: string;
};

export type ShowcaseShop = {
  slug: string;
  name: string;
  city: string;
  /** The shop's category names, in its own order. */
  categories: LocalizedText[];
  photos: ShowcasePhoto[];
};

const rowSchema = z.object({
  // The shop's slug becomes a link: the same rule as every URL slug.
  slug: slugSchema,
  name: z.string(),
  city: z.string(),
  categories: z.array(
    z.object({ name: localizedTextSchema, sort: z.number() }),
  ),
  products: z.array(
    z.object({
      slug: z.string(),
      name: localizedTextSchema,
      image_path: z.string().nullable(),
    }),
  ),
});

/**
 * Checks the rows from the database and shapes them for the page: categories
 * in the shop's order, and the first few products that have a photo. A row
 * of the wrong shape (a name without English) throws, so the page shows its
 * error state instead of a blank row.
 */
export function toShowcaseShops(rows: unknown): ShowcaseShop[] {
  return z
    .array(rowSchema)
    .parse(rows)
    .map((row) => ({
      slug: row.slug,
      name: row.name,
      city: row.city,
      categories: [...row.categories]
        .sort((a, b) => a.sort - b.sort)
        .map((category) => category.name),
      photos: row.products
        .flatMap((product) =>
          product.image_path
            ? [
                {
                  slug: product.slug,
                  name: product.name,
                  imagePath: product.image_path,
                },
              ]
            : [],
        )
        .slice(0, SHOWCASE_PHOTOS),
    }));
}

/**
 * "Breads, Cakes, Biscuits": the names as a list in the page's language,
 * with commas and no "and" (Intl's "unit" list), since it reads as a list
 * of what's on the shelves, not a sentence.
 */
export function describeCategories(names: string[], locale: string): string {
  return new Intl.ListFormat(locale, { style: "short", type: "unit" }).format(
    names,
  );
}

// Reading a shop's catalogue (categories and products), cached on the server.
//
// How the cache works, in order:
//   1. `getCatalogue(slug)` checks the slug first (slug.ts): a malformed one
//      returns null without touching the database or the cache.
//   2. `loadCatalogue` is a "use cache" function: one entry per shop, shared
//      by every visitor and every language (names keep all their languages;
//      the page picks one). One query: the shop with its categories and
//      products embedded.
//   3. The entry is tagged `catalogue:<slug>`. When a product or category
//      changes, the database calls our webhook (app/api/webhooks/catalogue),
//      which expires that tag, so the next visitor gets fresh data.
//   4. `cacheLife("days")` is the safety net if a webhook call is lost
//      (the database sends it once and doesn't retry); a deploy also starts a
//      fresh cache.
//
// What can go wrong: a database error throws (the shop's error page shows;
// errors are not cached, so the next visit tries again). A row that breaks
// the expected shape (a name without English) throws too, rather than
// showing a blank card.
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { createPublicClient } from "@/lib/supabase/public";
import {
  type Catalogue,
  localizedTextSchema,
  optionalTextSchema,
  sortProducts,
} from "../catalogue";
import { parseSlug } from "../slug";

/**
 * A small shop's whole shelf fits on one page. Past this, the grid shows
 * the first products only (keyset pagination is Step 39's subject).
 */
export const MAX_PRODUCTS = 500;

/** The cache tag for one shop's catalogue: expire it when it changes. */
export function catalogueTag(shopSlug: string) {
  return `catalogue:${shopSlug}`;
}

const rowSchema = z.object({
  categories: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      name: localizedTextSchema,
      sort: z.number(),
    }),
  ),
  products: z.array(
    z.object({
      slug: z.string(),
      name: localizedTextSchema,
      description: optionalTextSchema,
      price_paise: z.number().int().positive(),
      in_stock: z.boolean(),
      image_path: z.string().nullable(),
      category_id: z.string().nullable(),
    }),
  ),
});

/** The shop's catalogue, or null if there's no such shop. */
export async function getCatalogue(slug: string): Promise<Catalogue | null> {
  const valid = parseSlug(slug);
  return valid ? loadCatalogue(valid) : null;
}

async function loadCatalogue(slug: string): Promise<Catalogue | null> {
  "use cache";
  cacheLife("days");
  cacheTag(catalogueTag(slug));

  const { data, error } = await createPublicClient()
    .from("shops")
    .select(
      "categories(id, slug, name, sort), products(slug, name, description, price_paise, in_stock, image_path, category_id)",
    )
    .eq("slug", slug)
    .limit(MAX_PRODUCTS, { referencedTable: "products" })
    .maybeSingle();
  if (error) {
    throw new Error(
      `Couldn't load the catalogue of "${slug}": ${error.message}`,
    );
  }
  if (!data) return null;

  const row = rowSchema.parse(data);
  const categories = row.categories.map(({ slug, name, sort }) => ({
    slug,
    name,
    sort,
  }));
  const slugById = new Map(row.categories.map((c) => [c.id, c.slug]));
  const products = row.products.map((p) => ({
    slug: p.slug,
    name: p.name,
    description: p.description,
    pricePaise: p.price_paise,
    inStock: p.in_stock,
    imagePath: p.image_path,
    categorySlug: (p.category_id && slugById.get(p.category_id)) ?? null,
  }));

  return {
    categories: [...categories].sort((a, b) => a.sort - b.sort),
    products: sortProducts(products, categories),
  };
}

// Reading a shop's catalogue (categories and products), cached on the server.
//
// How the cache works, in order:
//   1. `getCatalogue(slug)` checks the slug first (slug.ts): a malformed one
//      returns null without touching the database or the cache.
//   2. `loadCatalogue` is a "use cache" function: one entry per shop, shared
//      by every visitor and every language (names keep all their languages;
//      the page picks one). The shop with its categories in one query, then
//      every product, in batches by id (readAll: keyset paging, no cap), so
//      a shop of any size is whole: the shelves, the browser's search, the
//      cart's prices and the product pages all need every product.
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
// showing a blank card. The batches are separate reads: a product saved
// mid-read may be missed, but its save also expires the tag (step 3), so
// the next visitor reads it.
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { createPublicClient } from "@/lib/supabase/public";
import { READ_BATCH, readAll } from "@/lib/supabase/read-all";
import {
  type Catalogue,
  localizedTextSchema,
  optionalTextSchema,
  sortProducts,
} from "../catalogue";
import { parseSlug } from "../slug";

const PRODUCT_COLUMNS =
  "id, slug, name, description, price_paise, in_stock, image_path, category_id";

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
      id: z.uuid(),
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

  const client = createPublicClient();
  const failed = (message: string) =>
    new Error(`Couldn't load the catalogue of "${slug}": ${message}`);
  const { data: shop, error } = await client
    .from("shops")
    .select("id, categories(id, slug, name, sort)")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw failed(error.message);
  if (!shop) return null;

  // Batches of the shop's products in id order, each after the last id
  // (the index products_shop_id_id_idx starts there).
  const productRows = await readAll(
    async (after) => {
      let batch = client
        .from("products")
        .select(PRODUCT_COLUMNS)
        .eq("shop_id", shop.id)
        .order("id")
        .limit(READ_BATCH);
      if (after) batch = batch.gt("id", after);
      const { data, error } = await batch;
      if (error) throw failed(error.message);
      return data;
    },
    (product) => product.id,
  );

  const row = rowSchema.parse({
    categories: shop.categories,
    products: productRows,
  });
  const categories = row.categories.map(({ slug, name, sort }) => ({
    slug,
    name,
    sort,
  }));
  const slugById = new Map(row.categories.map((c) => [c.id, c.slug]));
  const products = row.products.map((p) => ({
    id: p.id,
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

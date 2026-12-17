// A product and a category as the admin shows them, and the check that
// turns a database row into one. Pure and safe for the browser (types for
// the list and the form); the reads live in server/admin-products.ts.
//
// Rows are checked with Zod even though they come from our own database:
// a row that breaks the expected shape (a name without English) throws
// here, so the page shows its error state instead of a blank or wrong row.
import { z } from "zod";
import {
  type LocalizedText,
  localize,
  localizedTextSchema,
} from "@/features/catalog/catalogue";
import { type ProductInput, paiseToRupeesText } from "./product-schema";

export type AdminProduct = {
  id: string;
  slug: string;
  name: LocalizedText;
  pricePaise: number;
  inStock: boolean;
  imagePath: string | null;
  categoryId: string | null;
};

export type AdminCategory = { id: string; name: LocalizedText };

/** The columns the admin reads, for `.select(...)`. */
export const ADMIN_PRODUCT_COLUMNS =
  "id, slug, name, price_paise, in_stock, image_path, category_id";

const productRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: localizedTextSchema,
  price_paise: z.number().int().positive(),
  in_stock: z.boolean(),
  image_path: z.string().nullable(),
  category_id: z.string().nullable(),
});

const categoryRowSchema = z.object({
  id: z.string(),
  name: localizedTextSchema,
});

export function toAdminProduct(row: unknown): AdminProduct {
  const p = productRowSchema.parse(row);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    pricePaise: p.price_paise,
    inStock: p.in_stock,
    imagePath: p.image_path,
    categoryId: p.category_id,
  };
}

export function toAdminCategory(row: unknown): AdminCategory {
  return categoryRowSchema.parse(row);
}

/** By English name, so an owner finds a product where they expect it. */
export function sortByName(products: AdminProduct[]): AdminProduct[] {
  return [...products].sort((a, b) =>
    (a.name.en as string).localeCompare(b.name.en as string, "en", {
      sensitivity: "base",
    }),
  );
}

/** One row of the admin's product list, ready to show. */
export type ProductListItem = {
  id: string;
  slug: string;
  name: string;
  categoryName: string | null;
  pricePaise: number;
  inStock: boolean;
  imageSrc: string | null;
};

/**
 * Products as list rows: names in this language (English when missing),
 * the category's name instead of its id, the photo's URL. `imageSrc` is
 * passed in (productImageUrl with the Supabase URL), so this stays pure.
 */
export function toListItems(
  products: AdminProduct[],
  categories: AdminCategory[],
  locale: string,
  imageSrc: (path: string | null) => string | null,
): ProductListItem[] {
  const categoryName = new Map(
    categories.map((c) => [c.id, localize(c.name, locale)]),
  );
  return products.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: localize(p.name, locale),
    categoryName: (p.categoryId && categoryName.get(p.categoryId)) ?? null,
    pricePaise: p.pricePaise,
    inStock: p.inStock,
    imageSrc: imageSrc(p.imagePath),
  }));
}

/** The form's starting values: an existing product's, or a new one's. */
export function formValuesFor(product: AdminProduct | null): ProductInput {
  if (!product) {
    return {
      name: "",
      price: "",
      categoryId: "",
      inStock: true,
      slug: "",
      imagePath: null,
    };
  }
  return {
    name: product.name.en as string,
    price: paiseToRupeesText(product.pricePaise),
    categoryId: product.categoryId ?? "",
    inStock: product.inStock,
    slug: product.slug,
    imagePath: product.imagePath,
  };
}

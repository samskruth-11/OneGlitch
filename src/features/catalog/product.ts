// What a product page needs from the shop's cached catalogue: the product,
// its category (for the breadcrumb and the "Cakes" label) and a few other
// products for "More from <shop>". Pure, so the rules are tested without a
// database; the page reads the catalogue from the cache and calls this.
import type { Catalogue, CatalogueProduct, Category } from "./catalogue";

/** How many other products "More from <shop>" shows (one row of four). */
export const RELATED_COUNT = 4;

export type ProductInCatalogue = {
  product: CatalogueProduct;
  /** null when the product has no category, or one that isn't listed. */
  category: Category | null;
  related: CatalogueProduct[];
};

/**
 * The product with this slug, or null when the shop has none. Related
 * products, never the product itself: in stock before sold out (a shopper
 * can buy them today); inside each, the same category before the rest of
 * the shop; then shelf order (the catalogue is already sorted).
 */
export function findProduct(
  catalogue: Catalogue,
  productSlug: string,
  relatedCount = RELATED_COUNT,
): ProductInCatalogue | null {
  const product = catalogue.products.find((p) => p.slug === productSlug);
  if (!product) return null;

  const category =
    catalogue.categories.find((c) => c.slug === product.categorySlug) ?? null;

  const others = catalogue.products.filter((p) => p.slug !== productSlug);
  const rank = (p: CatalogueProduct) =>
    (p.inStock ? 0 : 2) + (p.categorySlug === product.categorySlug ? 0 : 1);
  // Array sort is stable, so shelf order holds inside each rank.
  const related = [...others]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, relatedCount);

  return { product, category, related };
}

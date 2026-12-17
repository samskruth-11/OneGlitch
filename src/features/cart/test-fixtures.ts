// Fictional products for the cart's and checkout's tests and stories, in
// one place instead of a copy in each file (one source of truth).
// Only tests and stories import it, so it never reaches the app's bundle.
import type { CartProduct } from "./cart-view";

/**
 * A CartProduct with plain defaults (named after its slug, ₹40, in stock,
 * no photo): pass only what the test is about.
 */
export function cartProduct(
  product: Pick<CartProduct, "slug"> & Partial<CartProduct>,
): CartProduct {
  return {
    name: product.slug,
    pricePaise: 4000,
    inStock: true,
    imageSrc: null,
    ...product,
  };
}

/**
 * Kesari Oven's shelf as the cart and checkout tests and stories use it:
 * two breads, a rusk, and a cake sold out today. Prices that make totals
 * easy to check by hand: 2 × ₹40 + ₹45.50 = ₹125.50.
 */
export const bakeryProducts: readonly CartProduct[] = [
  cartProduct({ slug: "ladi-pav", name: "Ladi pav (6 pcs)", pricePaise: 4000 }),
  cartProduct({
    slug: "milk-bread",
    name: "Milk bread, 400 g",
    pricePaise: 4550,
  }),
  cartProduct({
    slug: "rava-rusk",
    name: "Rava rusk, 300 g",
    pricePaise: 9000,
  }),
  cartProduct({
    slug: "plum-cake",
    name: "Plum cake, 500 g",
    pricePaise: 52000,
    inStock: false,
  }),
];

// Turns a cached catalogue into what the storefront draws: ready-to-render
// product cards, as shelves (one per category, in the shop's order) on the
// shop's first page or as one flat list (a category page, search results).
// Pure, so the rules are tested without React or a database.
import type { ProductCardProps } from "./components/product-card";
import { type Catalogue, type CatalogueProduct, localize } from "./catalogue";
import { productImageUrl } from "./product-image";

export type ProductCardItem = Omit<
  ProductCardProps,
  "action" | "className" | "titleAs"
> & {
  /** The product's slug: unique on a page, so React's key for the card. */
  key: string;
  /** The product's database id: what the card's Add puts in the cart. */
  productId: string;
};

export type Shelf = {
  /** The category's slug; null for products without a category. */
  slug: string | null;
  /** The category's name in this language; null for the uncategorised shelf. */
  title: string | null;
  items: ProductCardItem[];
};

export type CardOptions = {
  locale: string;
  supabaseUrl: string;
  /** The product page's URL for a product slug (Step 24's route). */
  productHref: (productSlug: string) => string;
  /** How many cards, from the top of the page, load their photos first. */
  priorityCount?: number;
};

/**
 * Cards for a flat list of products (a category page, search results), in
 * the order given; the first `priorityCount` load their photos first.
 */
export function buildCards(
  products: readonly CatalogueProduct[],
  options: CardOptions,
): ProductCardItem[] {
  return toCards(products, options, 0);
}

function toCards(
  products: readonly CatalogueProduct[],
  { locale, supabaseUrl, productHref, priorityCount = 4 }: CardOptions,
  firstPosition: number,
): ProductCardItem[] {
  return products.map((p, i) => ({
    key: p.slug,
    productId: p.id,
    name: localize(p.name, locale),
    pricePaise: p.pricePaise,
    href: productHref(p.slug),
    imageSrc: productImageUrl(supabaseUrl, p.imagePath),
    inStock: p.inStock,
    priority: firstPosition + i < priorityCount,
  }));
}

/**
 * One shelf per category that has products, in the catalogue's order
 * (categories sorted, products sorted inside them); products without a
 * category on a last, untitled shelf. Empty categories are left out.
 * Photo priority counts across shelves, from the top of the page.
 */
export function buildShelves(
  { categories, products }: Catalogue,
  options: CardOptions,
): Shelf[] {
  const known = new Set(categories.map((c) => c.slug));
  const order: (string | null)[] = [...categories.map((c) => c.slug), null];
  let position = 0;

  return order.flatMap((slug) => {
    const onShelf = products.filter((p) =>
      slug === null
        ? p.categorySlug === null || !known.has(p.categorySlug)
        : p.categorySlug === slug,
    );
    if (onShelf.length === 0) return [];
    const category = categories.find((c) => c.slug === slug);
    const items = toCards(onShelf, options, position);
    position += onShelf.length;
    return [
      {
        slug,
        title: category ? localize(category.name, options.locale) : null,
        items,
      },
    ];
  });
}

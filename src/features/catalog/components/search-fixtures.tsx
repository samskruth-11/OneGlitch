// Fictional products for ShopSearch's stories and tests, with the cards and
// shelf the server would draw for them.
import { localize } from "../catalogue";
import type { FilterableProduct } from "../filters";
import { ProductCard } from "./product-card";
import { ProductGrid } from "./product-shelf";

export const SEARCH_PRODUCTS: FilterableProduct[] = [
  {
    slug: "ladi-pav",
    name: { en: "Ladi pav" },
    pricePaise: 4000,
    inStock: true,
    categorySlug: "breads",
  },
  {
    slug: "milk-bread",
    name: { en: "Milk bread" },
    pricePaise: 4500,
    inStock: false,
    categorySlug: "breads",
  },
  {
    slug: "pav-bhaji-bun",
    name: { en: "Pav bhaji bun" },
    pricePaise: 3000,
    inStock: true,
    categorySlug: "breads",
  },
  {
    slug: "plum-cake",
    name: { en: "Plum cake" },
    pricePaise: 32000,
    inStock: true,
    categorySlug: "cakes",
  },
  {
    slug: "benne-biscuit",
    name: { en: "Benne biscuit" },
    pricePaise: 9000,
    inStock: true,
    categorySlug: "biscuits",
  },
];

const items = SEARCH_PRODUCTS.map((p) => ({
  key: p.slug,
  productId: `id-${p.slug}`,
  name: localize(p.name, "en"),
  pricePaise: p.pricePaise,
  href: `#${p.slug}`,
  imageSrc: null,
  inStock: p.inStock,
}));

/** Result cards, by slug, as ShopSearchSection draws them. */
export const SEARCH_CARDS = Object.fromEntries(
  items.map(({ key, ...card }) => [
    key,
    <ProductCard key={key} {...card} titleAs="h2" />,
  ]),
);

/** The page's usual content: all products in one grid, marked for tests. */
export const SEARCH_SHELVES = (
  <div data-testid="shelves">
    <ProductGrid items={items} className="mt-6" />
  </div>
);

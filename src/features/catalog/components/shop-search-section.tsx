// ShopSearchSection: connects ShopSearch (client, props only) to a page's
// products, on the server, while the page renders (so at build time for the
// prerendered shops).
//
// - Every product's card is drawn here once, with its add button, as a
//   result card (an h2: results sit right under the page's h1). ShopSearch
//   only picks which cards to show and in what order: the browser gets no
//   card code, and a photo's URL is built in one place (buildCards).
// - Result cards' photos load lazily (priorityCount 0): they're not on
//   screen when the page opens, so they mustn't compete with the shelves'.
// - The browser gets the products' search fields only (toFilterable), and
//   only the `Search` words (with the two groups the root layout already
//   sends: a nested provider replaces its parent's messages).
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { cardCartAction } from "@/features/cart/components/card-cart-action";
import { getPathname } from "@/features/i18n/navigation";
import type { Locale } from "@/features/i18n/routing";
import { publicEnv } from "@/lib/env/public";
import type { CatalogueProduct } from "../catalogue";
import { productPath } from "../paths";
import { toFilterable } from "../search";
import { buildCards } from "../shelves";
import { ProductCard } from "./product-card";
import { ShopSearch, type ShopSearchProps } from "./shop-search";

type ShopSearchSectionProps = Pick<
  ShopSearchProps,
  "category" | "nav" | "children"
> & {
  shop: string;
  locale: Locale;
  /** The page's products, in shelf order. */
  products: readonly CatalogueProduct[];
};

export async function ShopSearchSection({
  shop,
  locale,
  products,
  category,
  nav,
  children,
}: ShopSearchSectionProps) {
  const messages = await getMessages();
  const action = cardCartAction(shop);
  const items = buildCards(products, {
    locale,
    supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    productHref: (product) =>
      getPathname({ href: productPath(shop, product), locale }),
    priorityCount: 0,
  });
  const cards = Object.fromEntries(
    items.map((item) => {
      const { key, ...card } = item;
      return [
        key,
        <ProductCard key={key} {...card} titleAs="h2" action={action(item)} />,
      ];
    }),
  );

  return (
    <NextIntlClientProvider
      messages={{
        Error: messages.Error,
        Shop: messages.Shop,
        Search: messages.Search,
      }}
    >
      <ShopSearch
        products={products.map(toFilterable)}
        cards={cards}
        category={category}
        nav={nav}
      >
        {children}
      </ShopSearch>
    </NextIntlClientProvider>
  );
}

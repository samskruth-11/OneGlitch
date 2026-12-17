// The add-to-cart control for every card in a shop's grids: pages pass
// `action={cardCartAction(shop)}` to ProductGrid or ProductShelf. Runs on the
// server while the page renders; only AddToCart itself is client code.
import type { ProductCardItem } from "@/features/catalog/shelves";
import { AddToCart } from "./add-to-cart";

export function cardCartAction(shop: string) {
  // A card's key is its product's slug (shelves.ts).
  return function cartActionForCard(
    item: Pick<ProductCardItem, "key" | "name">,
  ) {
    return <AddToCart shop={shop} slug={item.key} name={item.name} />;
  };
}

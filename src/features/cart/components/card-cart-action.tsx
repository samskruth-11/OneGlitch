// The add-to-cart control for every card in a shop's grids: pages pass
// `action={cardCartAction(shop)}` to ProductGrid or ProductShelf. Runs on the
// server while the page renders; only AddToCart itself is client code.
import type { ProductCardItem } from "@/features/catalog/shelves";
import { AddToCart } from "./add-to-cart";

export function cardCartAction(shop: string) {
  // The cart holds the product's id, never its slug (cart.ts).
  return function cartActionForCard(
    item: Pick<ProductCardItem, "productId" | "name">,
  ) {
    return (
      <AddToCart shop={shop} productId={item.productId} name={item.name} />
    );
  };
}

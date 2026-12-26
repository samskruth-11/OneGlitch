// The shop's products as the cart sheet needs them (CartProduct), built on
// the server from the cached catalogue, in the page's language, and passed
// to the cart (a Client Component). Only what the sheet shows: no
// descriptions or categories, to keep what's sent to the browser small.
import { type Catalogue, localize } from "@/features/catalog/catalogue";
import { productImageUrl } from "@/features/catalog/product-image";
import type { CartProduct } from "./cart-view";

type Options = { locale: string; supabaseUrl: string };

export function toCartProducts(
  { products }: Catalogue,
  { locale, supabaseUrl }: Options,
): CartProduct[] {
  return products.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: localize(p.name, locale),
    pricePaise: p.pricePaise,
    inStock: p.inStock,
    imageSrc: productImageUrl(supabaseUrl, p.imagePath),
  }));
}

import { describe, expect, it } from "vitest";
import type { Catalogue } from "@/features/catalog/catalogue";
import { toCartProducts } from "./cart-products";

const catalogue: Catalogue = {
  categories: [],
  products: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      slug: "ladi-pav",
      name: { en: "Ladi pav", kn: "ಲಾದಿ ಪಾವ್" },
      description: { en: "Soft rolls." },
      pricePaise: 4000,
      inStock: true,
      imagePath: "kesari-oven/ladi-pav.avif",
      categorySlug: "breads",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      slug: "plum-cake",
      name: { en: "Plum cake" },
      description: {},
      pricePaise: 52000,
      inStock: false,
      imagePath: null,
      categorySlug: null,
    },
  ],
};

const options = { supabaseUrl: "https://example.supabase.co" };

describe("toCartProducts", () => {
  it("keeps only what the cart shows, in the page's language", () => {
    const [ladiPav, plumCake] = toCartProducts(catalogue, {
      ...options,
      locale: "kn",
    });
    expect(ladiPav).toEqual({
      // The id is what a cart line holds; the slug only adopts old carts.
      id: "11111111-1111-4111-8111-111111111111",
      slug: "ladi-pav",
      name: "ಲಾದಿ ಪಾವ್",
      pricePaise: 4000,
      inStock: true,
      imageSrc:
        "https://example.supabase.co/storage/v1/object/public/product-images/kesari-oven/ladi-pav.avif",
    });
    // English when there's no translation; no photo stays null.
    expect(plumCake).toMatchObject({ name: "Plum cake", imageSrc: null });
  });
});

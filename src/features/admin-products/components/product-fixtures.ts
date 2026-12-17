// Shared data for the admin products' stories: no network, no database.
import type { ProductListItem } from "../admin-product";
import type { ProductInput } from "../product-schema";
import type { CategoryOption } from "./product-form";

/**
 * A stand-in photo: a warm gradient as an SVG data URL. Named colours,
 * because these are a picture's pixels, not UI styling.
 */
export const STAND_IN_PHOTO =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><defs><linearGradient id="g"><stop offset="0" stop-color="wheat"/><stop offset="1" stop-color="peru"/></linearGradient></defs><rect width="4" height="3" fill="url(#g)"/></svg>`,
  );

export const BREADS = "2b8c6f4e-3d1a-4c5b-9e7f-1a2b3c4d5e6f";
export const CAKES = "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a";

export const categoryOptions: CategoryOption[] = [
  { id: BREADS, name: "Breads" },
  { id: CAKES, name: "Cakes" },
];

export const ladiPavValues: ProductInput = {
  name: "Ladi pav (6 pcs)",
  price: "40",
  categoryId: BREADS,
  inStock: true,
  slug: "ladi-pav-6",
  imagePath: "kesari-oven/ladi-pav-6.avif",
};

const row = (
  slug: string,
  name: string,
  pricePaise: number,
  categoryName: string | null,
  more: Partial<ProductListItem> = {},
): ProductListItem => ({
  id: slug,
  slug,
  name,
  categoryName,
  pricePaise,
  inStock: true,
  imageSrc: STAND_IN_PHOTO,
  ...more,
});

/** A small bakery's shelf: one sold out, one without a photo or category. */
export const bakeryItems: ProductListItem[] = [
  row("benne-biscuit-200g", "Benne biscuit, 200 g", 6000, "Breads"),
  row("black-forest-500g", "Black forest cake, 500 g", 45000, "Cakes"),
  row("ladi-pav-6", "Ladi pav (6 pcs)", 4000, "Breads"),
  row("plum-cake-500g", "Plum cake, 500 g", 32000, "Cakes", {
    inStock: false,
  }),
  row("rusk-300g", "Rusk, 300 g", 5500, null, { imageSrc: null }),
];

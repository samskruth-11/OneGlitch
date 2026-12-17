// The live catalogue rows the e2e tests walk through, in one place: if the
// seed changes (or an owner renames a product), only this file changes.
// They're the seed's fictional shop and products (supabase/seed.sql), read
// from the live database, which the tests never write to.

export const SHOP = {
  slug: "kesari-oven",
  name: "Kesari Oven",
  path: "/store/kesari-oven",
} as const;

/** In stock, in the Breads category, ₹40. */
export const PRODUCT = {
  slug: "ladi-pav-6",
  name: "Ladi pav (6 pcs)",
  price: "₹40",
  path: "/store/kesari-oven/p/ladi-pav-6",
} as const;

export const CATEGORY = {
  slug: "breads",
  name: "Breads",
  path: "/store/kesari-oven/c/breads",
} as const;

// Finds the shop, and the category or product a page is about, in a URL
// path, with or without a language prefix:
//   /store/kesari-oven              → { shop: "kesari-oven", item: null }
//   /kn/store/kesari-oven/search    → { shop: "kesari-oven", item: null }
//   /store/kesari-oven/c/breads     → { shop, item: { kind: "category", slug: "breads" } }
//   /store/kesari-oven/p/rusk       → { shop, item: { kind: "product", slug: "rusk" } }
//   /                               → null   (not a shop page)
//   /xx/store/kesari-oven           → null   (xx isn't one of our locales)
// The proxy uses it to decide what to check before a page renders. Pure,
// so it's tested without a request. Values come back as written; checking
// them is the caller's job.
import { STORE_SEGMENT } from "@/features/catalog/paths";

/** The thing a shop page is about, under the shop: /c/<slug> or /p/<slug>. */
export type StorefrontItem = { kind: "category" | "product"; slug: string };

export type StorefrontPath = { shop: string; item: StorefrontItem | null };

const KIND_BY_SECTION: Record<string, StorefrontItem["kind"]> = {
  c: "category",
  p: "product",
};

export function storefrontPathFromUrl(
  pathname: string,
  locales: readonly string[],
): StorefrontPath | null {
  // "/kn/store/kesari-oven/c/breads" → ["kn", "store", "kesari-oven", "c", "breads"]
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] && locales.includes(parts[0])) parts.shift();
  const [segment, shop, section, slug] = parts;
  if (segment !== STORE_SEGMENT || !shop) return null;
  const kind = section ? KIND_BY_SECTION[section] : undefined;
  return { shop, item: kind && slug ? { kind, slug } : null };
}

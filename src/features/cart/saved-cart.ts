// Reading the cart saved in the browser (localStorage). Anything there is
// untrusted: an older version of the app wrote it, another tab, or someone
// editing it by hand. So it's checked line by line with the same rules as
// the rest of the cart: a product id (a uuid), a whole quantity from 1 to
// MAX_QUANTITY. A bad line is dropped, not the whole cart, so one broken
// entry can't empty a shopper's basket. Pure, so it's tested without a
// browser.
//
// Carts saved before 24 Dec 2026 name products by slug (version 1). Those
// lines aren't thrown away and aren't trusted as ids: they're set aside as
// `legacy`, and turned into id lines once, the first time the shop's
// products are known (adoptLegacyLines), so the shopper's cart still holds
// what they chose.
import { z } from "zod";
import { slugSchema } from "@/features/catalog/slug";
import type { CartLine, Carts } from "./cart";
import { MAX_QUANTITY } from "./quantity";

/** A line from a cart saved before carts held product ids. */
export type LegacyLine = { readonly slug: string; readonly quantity: number };
export type LegacyCarts = Readonly<Record<string, readonly LegacyLine[]>>;

export type SavedCarts = { carts: Carts; legacy: LegacyCarts };

const quantity = z.number().int().min(1).max(MAX_QUANTITY);
const lineSchema = z.object({ productId: z.uuid(), quantity });
const legacySchema = z.object({ slug: slugSchema, quantity });

/** The carts in saved data, keeping only well-formed shops and lines. */
export function parseSavedCarts(saved: unknown): SavedCarts {
  const data = z
    .object({
      carts: z.record(z.string(), z.unknown()).optional(),
      legacy: z.record(z.string(), z.unknown()).optional(),
    })
    .safeParse(saved);
  if (!data.success) return { carts: {}, legacy: {} };

  const carts: Record<string, CartLine[]> = {};
  const legacy: Record<string, LegacyLine[]> = {};
  const shops = new Set([
    ...Object.keys(data.data.carts ?? {}),
    ...Object.keys(data.data.legacy ?? {}),
  ]);
  for (const shop of shops) {
    if (!slugSchema.safeParse(shop).success) continue;
    const lines = [
      ...asList(data.data.carts?.[shop]),
      ...asList(data.data.legacy?.[shop]),
    ];
    const ids = new Set<string>();
    const slugs = new Set<string>();
    for (const line of lines) {
      const byId = lineSchema.safeParse(line);
      // A product listed twice keeps its first line.
      if (byId.success && !ids.has(byId.data.productId)) {
        ids.add(byId.data.productId);
        (carts[shop] ??= []).push(byId.data);
        continue;
      }
      const bySlug = legacySchema.safeParse(line);
      if (bySlug.success && !slugs.has(bySlug.data.slug)) {
        slugs.add(bySlug.data.slug);
        (legacy[shop] ??= []).push(bySlug.data);
      }
    }
  }
  return { carts, legacy };
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

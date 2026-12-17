"use server";

// Adding and editing a product, as server actions. The steps and their
// tests are in ../save-product.ts; this file connects them to the session
// client (the owner's own rights: RLS and column grants decide) and to the
// storefront's cache.
//
// What happens on a save, in order:
//   1. findMyShop: the shop slug from the browser must be one of the
//      signed-in user's shops; signed out or not theirs → "forbidden".
//   2. saveProduct checks the input again and writes as the user.
//   3. On success, updateTag expires the shop's cached catalogue, so the
//      owner sees the change on the storefront at once (read-your-own-
//      writes). The database's catalogue webhook does the same for everyone
//      a moment later; this just doesn't wait for it.
//   4. Answer with where to go: the product list with ?saved=<slug> (a
//      "Saved" line). The browser navigates there with next-intl's router,
//      which keeps the language: an action can't ask next-intl for the
//      language in Next.js 16 (`next/root-params`), so it can't redirect
//      itself (BUGS 2026-12-12, the same fix as signInAction).
// Next.js checks a server action's request comes from this site's origin.
import "server-only";
import { updateTag } from "next/cache";
import { z } from "zod";
import { adminProductsPath } from "@/features/admin/admin-path";
import { findMyShop } from "@/features/admin/server/admin-session";
import { localizedTextSchema } from "@/features/catalog/catalogue";
import { catalogueTag } from "@/features/catalog/server/catalogue";
import { createSessionClient } from "@/lib/supabase/server";
import {
  type ProductStore,
  type SaveProductOutcome,
  type SaveTarget,
  saveProduct,
} from "../save-product";

type SessionClient = Awaited<ReturnType<typeof createSessionClient>>;

/** A save's answer: where to go next, or why it was refused. */
export type ProductActionResult =
  | { ok: true; slug: string; redirectTo: string }
  | Extract<SaveProductOutcome, { ok: false }>;

export async function createProductAction(
  shopSlug: string,
  input: unknown,
): Promise<ProductActionResult> {
  return save(shopSlug, input, async () => ({ kind: "create" }));
}

export async function updateProductAction(
  shopSlug: string,
  productId: string,
  input: unknown,
): Promise<ProductActionResult> {
  return save(shopSlug, input, async (supabase, shopId) => {
    if (!z.uuid().safeParse(productId).success) return null;
    const { data, error } = await supabase
      .from("products")
      .select("name")
      .eq("id", productId)
      .eq("shop_id", shopId)
      .maybeSingle();
    if (error) throw new Error(`product read failed (${error.code})`);
    if (!data) return null;
    const currentName = localizedTextSchema.safeParse(data.name);
    return {
      kind: "update",
      id: productId,
      currentName: currentName.success ? currentName.data : {},
    };
  });
}

async function save(
  shopSlug: string,
  input: unknown,
  targetFor: (
    supabase: SessionClient,
    shopId: string,
  ) => Promise<SaveTarget | null>,
): Promise<ProductActionResult> {
  const shop = await findMyShop(shopSlug);
  if (!shop) return { ok: false, reason: "forbidden" };

  const supabase = await createSessionClient();
  let target: SaveTarget | null;
  try {
    target = await targetFor(supabase, shop.id);
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "product read failed",
    );
    return { ok: false, reason: "unavailable" };
  }
  if (!target) return { ok: false, reason: "not-found" };

  const outcome = await saveProduct(
    input,
    { shop, target },
    sessionStore(supabase),
  );
  if (!outcome.ok) return outcome;

  updateTag(catalogueTag(shop.slug));
  return {
    ok: true,
    slug: outcome.slug,
    redirectTo: `${adminProductsPath(shop.slug)}?saved=${outcome.slug}`,
  };
}

/** The two writes, as the signed-in user. */
function sessionStore(supabase: SessionClient): ProductStore {
  return {
    async insert(row) {
      const { error } = await supabase.from("products").insert(row);
      return { error };
    },
    async update(id, shopId, row) {
      const { data, error } = await supabase
        .from("products")
        .update(row)
        .eq("id", id)
        .eq("shop_id", shopId)
        .select("id");
      return { error, updated: data?.length ?? 0 };
    },
  };
}

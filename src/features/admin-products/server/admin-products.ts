// The admin's reads: a shop's products and categories, and one product to
// edit. Through the session client, not the storefront's cached catalogue:
// right after a save the owner must see the new values, and reading as the
// user keeps RLS in the loop if product reads are ever limited.
//
// The shop id always comes from requireShopMember (the server's membership
// check), never from the URL directly.
import "server-only";
import { z } from "zod";
import { READ_BATCH, readAll } from "@/lib/supabase/read-all";
import { createSessionClient } from "@/lib/supabase/server";
import {
  ADMIN_PRODUCT_COLUMNS,
  type AdminCategory,
  type AdminProduct,
  sortByName,
  toAdminCategory,
  toAdminProduct,
} from "../admin-product";

export type ShopShelf = {
  products: AdminProduct[];
  categories: AdminCategory[];
};

/**
 * Every product of the shop and its categories. The products come in
 * batches by id (readAll: keyset paging, no cap), so the list, its count
 * and its "sold out" total cover the whole shop; then sorted by name.
 */
export async function getShopShelf(shopId: string): Promise<ShopShelf> {
  const supabase = await createSessionClient();
  const [products, categories] = await Promise.all([
    readAll(
      async (after) => {
        let batch = supabase
          .from("products")
          .select(ADMIN_PRODUCT_COLUMNS)
          .eq("shop_id", shopId)
          .order("id")
          .limit(READ_BATCH);
        if (after) batch = batch.gt("id", after);
        const { data, error } = await batch;
        // Thrown to the page's error state; the code only, no data.
        if (error)
          throw new Error(`admin products read failed (${error.code})`);
        return data;
      },
      (product) => product.id,
    ),
    getShopCategories(shopId),
  ]);
  return {
    products: sortByName(products.map(toAdminProduct)),
    categories,
  };
}

/** The shop's categories in its own order (the form's choices). */
export async function getShopCategories(
  shopId: string,
): Promise<AdminCategory[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name")
    .eq("shop_id", shopId)
    .order("sort");
  if (error) throw new Error(`admin categories read failed (${error.code})`);
  return data.map(toAdminCategory);
}

/** One product of this shop, or null (unknown id, or another shop's). */
export async function getShopProduct(
  shopId: string,
  productId: string,
): Promise<AdminProduct | null> {
  if (!z.uuid().safeParse(productId).success) return null;
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("products")
    .select(ADMIN_PRODUCT_COLUMNS)
    .eq("id", productId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (error) throw new Error(`admin product read failed (${error.code})`);
  return data ? toAdminProduct(data) : null;
}

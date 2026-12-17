// The admin's product pages, built on Step 31's product list path.
//   /admin/<shop>/products          the list
//   /admin/<shop>/products/new      add a product
//   /admin/<shop>/products/<id>     edit one (by id: the link name can change)
import { adminProductsPath } from "@/features/admin/admin-path";

export const newProductPath = (shop: string) =>
  `${adminProductsPath(shop)}/new`;

export const editProductPath = (shop: string, productId: string) =>
  `${adminProductsPath(shop)}/${productId}`;

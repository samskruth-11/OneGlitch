// /admin/<shop>/products: the shop's products, to add and edit (Step 33).
//
// Rendering, in order:
//   1. The proxy has sent a signed-out visitor to the sign-in page.
//   2. The back link and heading are static; the rest needs the session
//      (request data), so it streams in a Suspense boundary with a list
//      skeleton of the same shape.
//   3. requireShopMember checks the user runs this shop (404 if not), then
//      the products and categories are read through the session client
//      (fresh after a save, not the storefront's cache).
//   4. ?saved=<slug> (set by the save action's redirect) marks that row.
// A failed read throws to ./error.tsx, which keeps the admin header.
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { ADMIN_HOME } from "@/features/admin/admin-path";
import { AdminBackLink } from "@/features/admin/components/admin-back-link";
import { requireShopMember } from "@/features/admin/server/admin-session";
import { toListItems } from "@/features/admin-products/admin-product";
import { ProductList } from "@/features/admin-products/components/product-list";
import { ProductListSkeleton } from "@/features/admin-products/components/product-skeletons";
import {
  editProductPath,
  newProductPath,
} from "@/features/admin-products/paths";
import { getShopShelf } from "@/features/admin-products/server/admin-products";
import { productImageUrl } from "@/features/catalog/product-image";
import { Link } from "@/features/i18n/navigation";
import { publicEnv } from "@/lib/env/public";

type Props = PageProps<"/[locale]/admin/[shop]/products">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminProducts");
  return { title: t("title") };
}

export default function ProductsPage({ params, searchParams }: Props) {
  const t = useTranslations("AdminProducts");
  const tAdmin = useTranslations("Admin");
  return (
    <>
      <AdminBackLink href={ADMIN_HOME}>{tAdmin("yourShops")}</AdminBackLink>
      <h1 className="mt-2 font-display text-display-md">{t("title")}</h1>
      <Suspense fallback={<ProductListSkeleton label={t("loading")} />}>
        <Products params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Products({ params, searchParams }: Props) {
  const { shop: slug } = await params;
  const shop = await requireShopMember(slug);
  const [{ saved }, shelf, locale, t] = await Promise.all([
    searchParams,
    getShopShelf(shop.id),
    getLocale(),
    getTranslations("AdminProducts.list"),
  ]);
  const items = toListItems(shelf.products, shelf.categories, locale, (path) =>
    productImageUrl(publicEnv.NEXT_PUBLIC_SUPABASE_URL, path),
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-base text-muted-foreground">{shop.name}</p>
        {items.length > 0 && (
          <Button asChild>
            <Link href={newProductPath(shop.slug)}>
              <Plus aria-hidden />
              {t("add")}
            </Link>
          </Button>
        )}
      </div>
      <ProductList
        className="mt-6"
        items={items}
        editHref={(item) => editProductPath(shop.slug, item.id)}
        newHref={newProductPath(shop.slug)}
        savedSlug={typeof saved === "string" ? saved : null}
      />
    </>
  );
}

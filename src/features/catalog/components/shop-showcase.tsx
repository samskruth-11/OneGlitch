// ShopShowcase: the landing page's shop rows, read on the server from the
// cached listShopShowcase (prerendered at build, so the home page stays
// static; refreshed by the "shops" and catalogue tags). Names in the page's
// language, photo URLs in the product-images bucket, each link with the
// language prefix when there is one. No shops at all → an EmptyState, not
// an empty list.
import { Store } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { getPathname } from "@/features/i18n/navigation";
import { publicEnv } from "@/lib/env/public";
import { localize } from "../catalogue";
import { shopPath } from "../paths";
import { productImageUrl } from "../product-image";
import { listShopShowcase } from "../server/shop-showcase";
import { describeCategories } from "../shop-showcase";
import { ShopRows } from "./shop-rows";

export async function ShopShowcase({ className }: { className?: string }) {
  const [shops, locale, t] = await Promise.all([
    listShopShowcase(),
    getLocale(),
    getTranslations("Home.shops"),
  ]);

  if (shops.length === 0) {
    return (
      <EmptyState
        titleAs="h3"
        icon={<Store />}
        title={t("emptyTitle")}
        description={t("emptyDescription")}
        className={className}
      />
    );
  }
  return (
    <ShopRows
      className={className}
      shops={shops.map((shop) => ({
        name: shop.name,
        city: shop.city,
        description: describeCategories(
          shop.categories.map((name) => localize(name, locale)),
          locale,
        ),
        href: getPathname({ href: shopPath(shop.slug), locale }),
        openLabel: t("open", { shop: shop.name }),
        photos: shop.photos.flatMap((photo) => {
          const src = productImageUrl(
            publicEnv.NEXT_PUBLIC_SUPABASE_URL,
            photo.imagePath,
          );
          return src ? [src] : [];
        }),
      }))}
    />
  );
}

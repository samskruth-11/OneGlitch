// The category row for a shop's pages: "All" plus each category that has
// products, linked to its prerendered page (/store/<shop>/c/<category>), in the
// visitor's language. Connects CategoryNav (props only) to the catalogue,
// the messages and locale-aware links; used by the shop page and each
// category page.
import { getTranslations } from "next-intl/server";
import { getPathname } from "@/features/i18n/navigation";
import type { Locale } from "@/features/i18n/routing";
import { type Catalogue, localize } from "../catalogue";
import { categoryPath, shopPath } from "../paths";
import { CategoryNav } from "./category-nav";

type ShopCategoryNavProps = {
  shop: string;
  catalogue: Catalogue;
  locale: Locale;
  /** The current category's slug; null on the shop's first page. */
  current: string | null;
  className?: string;
};

export async function ShopCategoryNav({
  shop,
  catalogue,
  locale,
  current,
  className,
}: ShopCategoryNavProps) {
  const t = await getTranslations("Catalogue");
  const href = (path: string) => getPathname({ href: path, locale });
  const stocked = new Set(catalogue.products.map((p) => p.categorySlug));

  const items = [
    {
      key: "_all",
      label: t("all"),
      href: href(shopPath(shop)),
      current: current === null,
    },
    ...catalogue.categories
      .filter((c) => stocked.has(c.slug))
      .map((c) => ({
        key: c.slug,
        label: localize(c.name, locale),
        href: href(categoryPath(shop, c.slug)),
        current: current === c.slug,
      })),
  ];

  return (
    <CategoryNav label={t("categories")} items={items} className={className} />
  );
}

// ShopBreadcrumb: the trail at the top of every page inside a shop
// ("All shops / Kesari Oven / Breads"). It adds the words and the language
// prefix to shopTrail's links and hands them to the Breadcrumb primitive.
//
// A Server Component. The pages give it the shop they have already read
// (a cached read), so it never touches the database itself.
import { useLocale, useTranslations } from "next-intl";
import { Breadcrumb, type Crumb } from "@/components/ui/breadcrumb";
import { getPathname } from "@/features/i18n/navigation";
import { shopTrail } from "../shop-trail";

type ShopBreadcrumbProps = {
  shop: { slug: string; name: string };
  /** Links between the shop and this page, e.g. a product's category. */
  between?: Crumb[];
  /** This page's name; leave out on the shop's first page. */
  page?: string;
  className?: string;
};

export function ShopBreadcrumb({
  shop,
  between,
  page,
  className,
}: ShopBreadcrumbProps) {
  const t = useTranslations("Shop");
  const locale = useLocale();
  const trail = shopTrail({
    shop,
    allShops: t("allShops"),
    href: (path) => getPathname({ href: path, locale }),
    between,
    page,
  });
  return (
    <Breadcrumb label={t("breadcrumb")} className={className} {...trail} />
  );
}

// The breadcrumb's trail for a page inside a shop, as a pure function:
//   the shop's first page   All shops / Kesari Oven
//   a category              All shops / Kesari Oven / Breads
//   a product               All shops / Kesari Oven / Breads / Ladi pav
//   checkout, an order      All shops / Kesari Oven / Checkout
// "All shops" goes to the home page's list of shops; the shop links to its
// first page everywhere except on that page itself, where it is the end of
// the trail. The header shows the app's name, so this trail is the way back
// to the shop from the pages under it.
import type { Crumb } from "@/components/ui/breadcrumb";
import {
  LANDING_SECTIONS,
  landingSectionHref,
} from "@/features/landing/sections";
import { shopPath } from "./paths";

type ShopTrailInput = {
  shop: { slug: string; name: string };
  /** The first link's words: "All shops". */
  allShops: string;
  /** Adds the language prefix to a path (getPathname). */
  href: (path: string) => string;
  /** Links between the shop and this page: a product's category. */
  between?: Crumb[];
  /** This page's name; leave out on the shop's first page. */
  page?: string;
};

export function shopTrail({
  shop,
  allShops,
  href,
  between = [],
  page,
}: ShopTrailInput): { crumbs: Crumb[]; current: string } {
  const home: Crumb = {
    label: allShops,
    href: href(landingSectionHref(LANDING_SECTIONS.shops)),
  };
  if (page === undefined) return { crumbs: [home], current: shop.name };
  return {
    crumbs: [
      home,
      { label: shop.name, href: href(shopPath(shop.slug)) },
      ...between,
    ],
    current: page,
  };
}

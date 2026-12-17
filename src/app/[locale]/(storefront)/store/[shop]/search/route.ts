// Old search-page links (/store/<shop>/search?q=pav&category=breads), from
// before search moved onto the shop's own pages (14 Dec 2026): a permanent
// redirect to the page that now searches, with the same search.
//   ?category=breads  → /store/<shop>/c/breads (the category is the path)
//   everything else   → /store/<shop>
//   q, available, sort → kept, in the one canonical order (filtersToQuery)
// Values parseFilters doesn't understand are dropped, as they always were.
// An unknown category lands on its 404 (the proxy checks it there).
import { hasLocale } from "next-intl";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { filtersToQuery, parseFilters } from "@/features/catalog/filters";
import { categoryPath, shopPath } from "@/features/catalog/paths";
import { getPathname } from "@/features/i18n/navigation";
import { routing } from "@/features/i18n/routing";

export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/[locale]/store/[shop]/search">,
) {
  const { locale: requested, shop } = await params;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;
  const { searchParams } = request.nextUrl;
  const filters = parseFilters({
    q: searchParams.get("q") ?? undefined,
    category: searchParams.get("category") ?? undefined,
    available: searchParams.get("available") ?? undefined,
    sort: searchParams.get("sort") ?? undefined,
  });
  const path = filters.category
    ? categoryPath(shop, filters.category)
    : shopPath(shop);

  const target = request.nextUrl.clone();
  target.pathname = getPathname({ href: path, locale });
  target.search = filtersToQuery({ ...filters, category: null });
  return NextResponse.redirect(target, 308);
}

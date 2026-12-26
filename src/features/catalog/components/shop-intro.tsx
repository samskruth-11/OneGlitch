// ShopIntro: the top of a shop's first page: the breadcrumb, then the
// shop's name as the page's heading. The header above shows the app's name,
// so this heading is where the shop says whose page it is.
//
// ShopIntroSkeleton has the same two rows, for the page's Suspense fallback
// and its loading.tsx, so the shelves don't move when the name arrives.
import { BreadcrumbSkeleton } from "@/components/ui/breadcrumb";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { ShopBreadcrumb } from "./shop-breadcrumb";

const headingClasses = "font-display text-display-md";

export function ShopIntro({ shop }: { shop: { slug: string; name: string } }) {
  return (
    <>
      <ShopBreadcrumb shop={shop} />
      <h1 className={headingClasses}>{shop.name}</h1>
    </>
  );
}

export function ShopIntroSkeleton() {
  return (
    <>
      <BreadcrumbSkeleton />
      {/* h-lh: exactly the heading's line height, whatever the screen. */}
      <Skeleton className={cn(headingClasses, "h-lh w-48 max-w-full")} />
    </>
  );
}

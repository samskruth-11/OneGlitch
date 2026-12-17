// ProductDetailSkeleton: the product page while it loads (an in-app click
// on a product the browser hasn't prefetched yet, or a product added after
// the build). Grey shapes in ProductDetail's layout (breadcrumb, square
// photo, category, name, price, three lines of description), on the same
// grid classes, so the photo doesn't jump when the page arrives.
//
// Loading is announced once, by the container (`role="status"` with hidden
// text, passed in translated); the grey boxes are hidden from screen readers.
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { productDetailClasses } from "./product-detail";

type ProductDetailSkeletonProps = {
  /** What screen readers hear: "Loading product". */
  label: string;
  className?: string;
};

export function ProductDetailSkeleton({
  label,
  className,
}: ProductDetailSkeletonProps) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {/* One line of breadcrumb: exactly text-sm's line height (`h-lh`). */}
      <Skeleton className="h-lh w-56 max-w-full text-sm" />
      <div className={productDetailClasses.grid}>
        <Skeleton className={cn(productDetailClasses.photo, "w-full")} />
        <div className="flex flex-col lg:pt-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="mt-2.5 h-8 w-4/5 lg:h-12" />
          <Skeleton className="mt-3 h-7 w-24 lg:mt-4 lg:h-11 lg:w-32" />
          <div className="mt-5 flex flex-col gap-2 lg:mt-7">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </div>
    </div>
  );
}

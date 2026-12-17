// ProductGridSkeleton: the shop page while its products load. Grey cards in
// the exact shape of ProductCard (square photo, name, detail, price) on the
// same grid, so nothing jumps when the real cards arrive.
//
// Loading is announced once, by the container (`role="status"` with hidden
// text); the grey boxes themselves are hidden from screen readers
// (Skeleton is aria-hidden).
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";

/**
 * The product grid's columns and gaps: two columns on phones, four from
 * 1024px (Step 18c's measurements). Step 22's grid uses the same classes.
 */
export const productGridClasses =
  "grid grid-cols-2 gap-x-3.5 gap-y-5.5 lg:grid-cols-4";

type ProductGridSkeletonProps = {
  /** How many cards: enough to fill a phone screen and a desktop row. */
  count?: number;
  className?: string;
};

export function ProductGridSkeleton({
  count = 8,
  className,
}: ProductGridSkeletonProps) {
  return (
    <div role="status" className={cn(productGridClasses, className)}>
      <span className="sr-only">Loading products</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-2.5">
          <Skeleton className="aspect-square w-full" />
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="mt-1 h-5 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

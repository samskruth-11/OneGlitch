// OrderStatusSkeleton: the order page while its status loads, in
// OrderStatusView's shape: the reference line, the heading, one line of
// detail, the freshness line, the six steps in a card, the order panel and
// the button. Text lines use `h-lh` at the real text size, so each is one
// line of that text high. Announced once (`role="status"`, hidden text);
// the shapes are hidden from screen readers by Skeleton.
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function OrderStatusSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className="mx-auto flex w-full max-w-lg flex-col gap-6">
      <span className="sr-only">{label}</span>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-lh w-56 text-sm" />
        <Skeleton className="h-lh w-64 text-display-md" />
        <Skeleton className="h-lh w-full text-base" />
        <Skeleton className="h-11 w-52" />
      </div>
      <Card className="gap-6 p-6">
        {[0, 1, 2, 3, 4, 5].map((step) => (
          <div key={step} className="flex items-center gap-3">
            <Skeleton className="size-7 rounded-full" />
            <Skeleton className="h-lh w-40 text-base" />
          </div>
        ))}
      </Card>
      <Skeleton className="h-40 w-full rounded-md" />
      <Skeleton className="h-12 w-full rounded-full" />
    </div>
  );
}

// The products pages' loading states: the list's and the form's shapes at
// their real sizes, so nothing jumps when the content streams in. Each is
// one `role="status"` with a name, so a screen reader hears "Loading
// products" once instead of a pile of empty boxes.
import { Skeleton } from "@/components/ui/skeleton";

export function ProductListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="mt-6 flex flex-col gap-3">
      <Skeleton className="h-5 w-40" />
      <div className="divide-y rounded-lg border bg-card">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3">
            <Skeleton className="size-14 rounded-md" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-6 w-14" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProductFormSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto]"
    >
      <div className="flex flex-col gap-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 lg:w-72">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="size-40 rounded-md" />
      </div>
    </div>
  );
}

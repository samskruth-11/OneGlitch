// Skeleton: a grey placeholder in the shape of content that is still
// loading, so the page keeps its layout (no jump when the content arrives)
// and the shopper sees what's coming.
//
// - Hidden from screen readers (`aria-hidden`): a pile of grey boxes means
//   nothing when read out. Announce loading once on the container instead:
//     <div role="status" aria-busy="true">
//       <span className="sr-only">Loading products</span>
//       <Skeleton className="aspect-square" /> …
//     </div>
// - The size comes from the caller (`h-4 w-32`, `aspect-square`): it should
//   match what will replace it.
// - It pulses gently; with "reduce motion" on, the base styles stop the
//   animation and it stays still.
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  );
}

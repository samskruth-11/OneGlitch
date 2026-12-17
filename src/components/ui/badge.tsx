// Badge: a small label for a status or a count ("New", "Out of stock", the
// number on the cart button). Not interactive, so it's a plain <span> with
// no minimum touch size, and it can render on the server.
//
// The clay accent marks state and counts (DECISIONS 2026-12-05), so `brand`
// is for counts that need attention and `brand-soft` for a highlighted
// status; everyday labels stay `neutral` or `outline`. Every text/background
// pair here is checked by the contrast test (tokens.test.ts).
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

export const badgeVariants = cva(
  // Every variant has a 1px border (transparent unless `outline`), so badges
  // side by side are the same height.
  "inline-flex w-fit shrink-0 items-center gap-1 rounded-full border border-transparent px-2.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums [&_svg]:size-3 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "bg-secondary text-secondary-foreground",
        outline: "border-border text-foreground",
        brand: "bg-brand text-brand-foreground",
        "brand-soft": "bg-brand-soft text-brand-soft-foreground",
        // On a photo ("Sold out today"): a solid surface, so the photo can't
        // lower the contrast.
        surface: "bg-card text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

export type BadgeProps = ComponentProps<"span"> &
  VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

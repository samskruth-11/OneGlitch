// EmptyState: what a page shows when there's nothing to list yet, with a
// way forward ("No products match these filters" → Clear filters; "Your
// cart is empty" → Browse products). Every list page has one (the rule:
// designed loading, empty and error states).
//
// Write it as an invitation, not an apology: say what's empty, then the one
// thing to do about it.
//
//   <EmptyState
//     icon={<ShoppingBag />}
//     title="Your cart is empty"
//     description="Add something from the shop and it will show up here."
//     action={<Button asChild><Link href="/">Browse products</Link></Button>}
//   />
//
// The title is a real heading (h2 by default, `titleAs` to fit the page).
// The not-found and error pages use it too, with an h1: same look, so every
// "nothing here" moment in the app feels like one family.
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type EmptyStateProps = {
  title: string;
  description?: string;
  /** A Lucide icon; it's decorative and hidden from screen readers. */
  icon?: ReactNode;
  /** Usually one Button (or a link styled as one). */
  action?: ReactNode;
  /** h1 when the state is the whole page (not found, error). */
  titleAs?: "h1" | "h2" | "h3";
  className?: string;
};

export function EmptyState({
  title,
  description,
  icon,
  action,
  titleAs: Title = "h2",
  className,
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center gap-3 px-6 py-12 text-center",
        className,
      )}
    >
      {icon && (
        <div
          aria-hidden
          className="mb-1 flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-6"
        >
          {icon}
        </div>
      )}
      <Title className="font-display text-display-sm text-foreground">
        {title}
      </Title>
      {description && (
        <p className="max-w-xs text-base text-body">{description}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

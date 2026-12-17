// CheckoutSkeleton: the checkout while it loads, and while the saved cart
// is read after hydration (the cart lives in the browser, so the server
// can't render it). Grey shapes on CheckoutView's grid, in the same
// structure: the summary card (title, count, rows, total) and the form
// card (title, description, three fields, the address group's four, the
// button).
// Text lines use `h-lh` with the real text size, so each is exactly one
// line of that text high, and the cards line up with the real ones
// (measured in Storybook; DESIGN-SYSTEM.md "CheckoutView").
//
// Loading is announced once (`role="status"` with hidden text, passed in
// translated); the shapes are hidden from screen readers by Skeleton.
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { checkoutClasses } from "./checkout-layout";

type CheckoutSkeletonProps = {
  /** What screen readers hear: "Loading checkout". */
  label: string;
  className?: string;
};

// The form's first fields: name (no hint), then mobile and email (with
// hints). The address group follows: its title, two full-width fields, then
// landmark and PIN code, side by side from `sm` as in CheckoutForm.
const WHO = [{ hint: false }, { hint: true }, { hint: true }] as const;

export function CheckoutSkeleton({ label, className }: CheckoutSkeletonProps) {
  return (
    <div role="status" className={cn(checkoutClasses.grid, className)}>
      <span className="sr-only">{label}</span>

      <Card className={cn("gap-3", checkoutClasses.summary)}>
        <CardHeading titleWidth="w-32" descriptionWidth="w-16" />
        <div className="divide-y">
          {[0, 1].map((row) => (
            <div key={row} className="flex justify-between gap-3 py-2.5">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-6 w-12" />
            </div>
          ))}
        </div>
        <div className="flex items-end justify-between border-t pt-3">
          <Skeleton className="h-lh w-12 text-base" />
          <Skeleton className="h-lh w-20 text-display-sm" />
        </div>
      </Card>

      <Card className={checkoutClasses.details}>
        <CardHeading titleWidth="w-44" descriptionWidth="w-72" />
        <div className="flex flex-col gap-5">
          {WHO.map(({ hint }, index) => (
            <FieldShape key={index} hint={hint} />
          ))}
          <div>
            <Skeleton className="mb-4 h-lh w-36 text-base" />
            <div className="flex flex-col gap-5">
              <FieldShape />
              <FieldShape />
              <div className="grid gap-5 sm:grid-cols-3">
                <FieldShape className="sm:col-span-2" />
                <FieldShape />
              </div>
            </div>
          </div>
          <Skeleton className="h-12 w-full rounded-full" />
        </div>
      </Card>
    </div>
  );
}

/** One Field: its label, its hint if it has one, and the 44px control. */
function FieldShape(props: { hint?: boolean; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", props.className)}>
      <Skeleton className="h-lh w-28 max-w-full text-sm" />
      {props.hint && <Skeleton className="h-lh w-64 max-w-full text-sm" />}
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

/** A CardHeader's two lines: the title and the quieter description. */
function CardHeading(props: { titleWidth: string; descriptionWidth: string }) {
  return (
    <div className="flex flex-col gap-1">
      <Skeleton className={cn("h-lh text-display-xs", props.titleWidth)} />
      <Skeleton
        className={cn("h-lh max-w-full text-sm", props.descriptionWidth)}
      />
    </div>
  );
}

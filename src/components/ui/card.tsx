// Card: a raised surface that groups related content (an order summary,
// a delivery address, a stat on the admin page). Product cards (Step 18) are
// built from it.
//
//   <Card>
//     <CardHeader>
//       <CardTitle>Order summary</CardTitle>
//       <CardDescription>3 items</CardDescription>
//     </CardHeader>
//     <CardContent>…</CardContent>
//     <CardFooter><Button>Checkout</Button></CardFooter>
//   </Card>
//
// - The padding lives on Card; the parts only stack. Simpler than padding on
//   every part, and a full-bleed photo can opt out with `className="p-0"`.
// - A hairline border and no shadow: shadows are only for things that float
//   above the page (DESIGN-SYSTEM.md "Shape, depth, motion").
// - CardTitle is a real heading (h3 by default; `as` picks the level that
//   fits the page's outline), in the display serif used for names.
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn(
        "flex flex-col gap-4 rounded-lg border border-border bg-card p-5 text-card-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn("flex flex-col gap-1", className)}
      {...props}
    />
  );
}

type CardTitleProps = ComponentProps<"h3"> & { as?: "h2" | "h3" | "h4" };

export function CardTitle({
  as: Heading = "h3",
  className,
  ...props
}: CardTitleProps) {
  return (
    <Heading
      data-slot="card-title"
      className={cn("font-display text-display-xs", className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("text-body", className)}
      {...props}
    />
  );
}

export function CardFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex items-center gap-3", className)}
      {...props}
    />
  );
}

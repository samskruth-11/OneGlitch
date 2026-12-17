// Label: the visible name of a form field. A native <label htmlFor>, so
// clicking it focuses the field and screen readers announce it, with no
// JavaScript. (shadcn uses Radix's Label, a Client Component whose only
// extra is stopping text selection on double-click; not worth shipping JS.)
//
//   <Label htmlFor="phone">Phone</Label>
//   <Input id="phone" type="tel" />
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Label({ className, ...props }: ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm font-medium text-foreground select-none",
        className,
      )}
      {...props}
    />
  );
}

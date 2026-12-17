// Input: a single-line text field, styled to our tokens (shadcn/ui's shape).
//
// - 44px high, like every tappable control.
// - Text is 16px (`text-md`): anything smaller makes iPhone Safari zoom the
//   page when the field is tapped.
// - The border is the `input` token, which reaches 3:1 against the page and
//   cards (WCAG 1.4.11), so the field is visible without its label.
// - An invalid field sets `aria-invalid` (and points `aria-describedby` at
//   its message); the red border follows that attribute, so screen readers
//   and sighted users get the same signal.
// - The focus ring comes from the base styles (globals.css).
// Always pair it with a <Label htmlFor> (label.tsx); a placeholder is not a
// label.
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-md border border-input bg-card px-4 text-md text-foreground",
        "transition-colors duration-(--duration-fast) ease-standard",
        "placeholder:text-muted-foreground",
        "aria-invalid:border-destructive",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

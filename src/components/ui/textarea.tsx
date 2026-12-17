// Textarea: a multi-line text field (a delivery address, a note), styled
// like Input so a form's fields look like one family.
//
// - 16px text (`text-md`): smaller makes iPhone Safari zoom the page.
// - At least 3 lines high (`min-h-28`), and it grows with what's typed
//   (`field-sizing: content`) up to about 10 lines, then scrolls. Browsers
//   without `field-sizing` keep the fixed height and the resize handle.
// - Same `input` border (3:1 against the page), same red border on
//   `aria-invalid`, same focus ring from the base styles (globals.css).
// Always pair it with a <Label htmlFor>; link a hint or an error message
// with `aria-describedby`.
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "block min-h-28 w-full min-w-0 resize-y rounded-md border border-input bg-card px-4 py-2.5 text-md text-foreground",
        "max-h-72 field-sizing-content",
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

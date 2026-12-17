"use client";

// Sheet: a panel that slides in over the page, for something you look at
// while staying where you are (the cart, filters). A Dialog underneath
// (Radix Dialog), so it has the same behaviour: focus moves in and stays in,
// Escape or a click on the scrim closes it, focus returns to the trigger.
// See dialog.tsx for the steps in order.
//
// - `side="right"` (default): full height, 384px wide at most; the cart on
//   tablet and desktop.
// - `side="bottom"`: up to 85% of the screen height, rounded top corners;
//   the thumb-friendly choice on phones. Its bottom padding grows on phones
//   with a home indicator (safe area), so the last button isn't covered.
// - Content taller than the sheet scrolls inside it; the page doesn't move.
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { DialogOverlay } from "./dialog";

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

const sheetVariants = cva(
  "fixed z-50 flex flex-col gap-4 overflow-y-auto bg-popover p-6 text-popover-foreground shadow-overlay",
  {
    variants: {
      side: {
        right: [
          "inset-y-0 right-0 h-full w-full max-w-sm rounded-l-xl",
          "data-[state=open]:animate-slide-in-right data-[state=closed]:animate-slide-out-right",
        ],
        bottom: [
          "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-xl pb-[max(1.5rem,env(safe-area-inset-bottom))]",
          "data-[state=open]:animate-slide-in-bottom data-[state=closed]:animate-slide-out-bottom",
        ],
      },
    },
    defaultVariants: { side: "right" },
  },
);

type SheetContentProps = ComponentProps<typeof DialogPrimitive.Content> &
  VariantProps<typeof sheetVariants>;

export function SheetContent({
  className,
  children,
  side,
  ...props
}: SheetContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="sheet-content"
        className={cn(sheetVariants({ side }), className)}
        {...props}
      >
        {children}
        <DialogPrimitive.Close asChild>
          <Button
            variant="ghost"
            size="icon"
            className="absolute top-3 right-3"
            aria-label="Close"
          >
            <X aria-hidden />
          </Button>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function SheetHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1 pr-10", className)}
      {...props}
    />
  );
}

/** Sits at the bottom of the sheet, however short the content is. */
export function SheetFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2", className)}
      {...props}
    />
  );
}

export function SheetTitle({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-display text-display-sm", className)}
      {...props}
    />
  );
}

export function SheetDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

"use client";

// Dialog: a window over the page that needs an answer before going on
// ("Remove this item?", a product quick view). Built on Radix Dialog, which
// does the hard accessibility work; this file only styles it.
//
// What Radix handles, in order:
//   1. Open (trigger click or `open` prop): renders Overlay + Content in a
//      portal at the end of <body>, so no parent's overflow or z-index can
//      clip it.
//   2. Moves focus into the dialog and traps it there (Tab cycles inside),
//      hides the rest of the page from screen readers, stops page scroll.
//   3. Escape, a click on the overlay, or a DialogClose closes it.
//   4. On close, plays the exit animation, then unmounts, then returns focus
//      to the element that opened it.
// What can go wrong: a dialog without DialogTitle has no accessible name
// (Radix warns in the console); a DialogDescription is optional.
import type { ComponentProps } from "react";
import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { cn } from "@/lib/cn";
import { Button } from "./button";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/** The dimmed layer behind a dialog or sheet. */
export function DialogOverlay({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-scrim",
        "data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out",
        className,
      )}
      {...props}
    />
  );
}

/** Widths: `md` for questions and short forms, `lg` for a product quick view. */
const dialogSizes = { md: "max-w-md", lg: "max-w-3xl" } as const;

type DialogContentProps = ComponentProps<typeof DialogPrimitive.Content> & {
  /** The round × in the corner. Turn off only if the dialog has its own close button. */
  showCloseButton?: boolean;
  size?: keyof typeof dialogSizes;
};

export function DialogContent({
  className,
  children,
  showCloseButton = true,
  size = "md",
  ...props
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          // Centred, with 16px of page showing on each side of a phone, and
          // above and below: a tall dialog scrolls inside instead of running
          // off a short screen (dvh: the height left by the browser's bars).
          "fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] -translate-1/2",
          "max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain",
          dialogSizes[size],
          "flex flex-col gap-4 rounded-xl bg-popover p-6 text-popover-foreground shadow-overlay",
          "data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out",
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-2 right-2"
              aria-label="Close"
            >
              <X aria-hidden />
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      // Room on the right for the × button.
      className={cn("flex flex-col gap-1 pr-10", className)}
      {...props}
    />
  );
}

/** Actions: stacked on phones (main action on top), in a row from `sm` up. */
export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-display text-display-sm", className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

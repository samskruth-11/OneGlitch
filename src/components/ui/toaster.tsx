"use client";

// Toaster + toast: short messages that appear at the bottom of the screen
// and go away by themselves ("Added to cart", "Couldn't save. Try again.").
// Built on sonner; this file only styles it with our tokens.
//
//   <Toaster />                       once, near the root (Step 19's shell)
//   toast("Added to cart", { action: { label: "Undo", onClick: undo } })
//   toast.error("Payment failed. Try again.")
//
// How it works:
//   1. `toast()` can be called from anywhere (an event handler, after a
//      server action); it adds the message to sonner's store.
//   2. The <Toaster> renders the messages in a live region (a `<section>`
//      with aria-live), so screen readers read each one when it appears,
//      without moving focus.
//   3. Each toast closes after 4 s; the timer pauses while the pointer is
//      over it or it has focus, and Alt+T jumps to the toasts by keyboard.
// What can go wrong: a toast is easy to miss, so never put the only copy of
// important information in one (a payment error also shows on the page).
import type { ComponentProps } from "react";
import { Toaster as Sonner } from "sonner";

export { toast } from "sonner";

export function Toaster(props: ComponentProps<typeof Sonner>) {
  return (
    <Sonner
      position="bottom-center"
      // Above the phone's home indicator and any floating cart bar.
      offset={{ bottom: 24 }}
      mobileOffset={{ bottom: 16 }}
      containerAriaLabel="Notifications"
      toastOptions={{
        // Sonner keeps its positioning and animation; we style the rest.
        unstyled: true,
        classNames: {
          // The error colours are keyed to sonner's data-type="error" on the
          // toast: a separate `error` class tied with bg-primary, which won.
          toast:
            "flex w-full items-center gap-3 rounded-lg bg-primary px-4 py-3 text-primary-foreground shadow-overlay sm:w-90 data-[type=error]:bg-destructive data-[type=error]:text-destructive-foreground",
          content: "flex flex-1 flex-col gap-0.5",
          title: "text-base font-medium",
          description: "text-sm",
          // Inverted on the inverted toast: still the tested primary pair.
          actionButton:
            "min-h-11 shrink-0 rounded-full bg-primary-foreground px-4 text-sm font-medium text-primary",
          icon: "[&_svg]:size-5",
        },
      }}
      {...props}
    />
  );
}

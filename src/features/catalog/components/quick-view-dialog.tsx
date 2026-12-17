"use client";

// QuickViewDialog: the window a product's quick view opens in, over the
// grid (the intercepting route @modal/(.)p/[product]). Only the open/close
// logic lives here; the content is passed in from the server
// (ProductQuickView), so it ships no extra JavaScript.
//
// How it opens and closes, in order:
//   1. A tap on a product card is a client-side navigation to
//      /store/<shop>/p/<product>. Next.js intercepts it and renders the
//      @modal slot's page, which shows this dialog, open. The URL is the
//      product's, so it can be copied or shared, and a refresh opens the
//      full product page instead.
//   2. Escape, the ×, or a tap on the dimmed page: Radix asks to close
//      (onOpenChange(false)); the dialog plays its exit animation and we go
//      back one step in history, to the grid's URL. The browser's Back
//      button closes it the same way.
//   3. The grid keeps its scroll position, because it was never left, and
//      focus goes back to the card link that opened the dialog. Radix would
//      send it to the dialog's trigger, and a dialog opened by a route has
//      none (focus fell to <body>, found by testing), so we remember what
//      had focus when the dialog showed and return focus there.
//
// The trap this avoids (found by testing, 8 Dec 2026): with Cache
// Components, Next.js doesn't unmount a route you leave; it hides it with
// React's <Activity> and keeps its state, to show it again as it was. So a
// dialog left "closed" stayed closed: opening the same product a second
// time changed the URL and showed nothing. The installed guide
// (preserving-ui-state.md) resets such state in a useLayoutEffect cleanup,
// which runs when the route is hidden; here that means "open again next
// time this route is shown".
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent } from "@/components/ui/dialog";

type QuickViewDialogProps = {
  children: ReactNode;
  /**
   * False when the content has no DialogDescription (a product without
   * one): Radix then expects `aria-describedby={undefined}`, said out loud,
   * and warns otherwise.
   */
  hasDescription: boolean;
};

export function QuickViewDialog({
  children,
  hasDescription,
}: QuickViewDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const openedFrom = useRef<HTMLElement | null>(null);

  // Runs each time the route is shown: the first time, and again when
  // Next.js shows a hidden route. Layout effects run before Radix moves
  // focus into the dialog, so this still sees the card link that opened it.
  // The cleanup runs when the route is hidden (or really unmounted).
  useLayoutEffect(() => {
    openedFrom.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => setOpen(true);
  }, []);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        setOpen(false);
        router.back();
      }}
    >
      <DialogContent
        size="lg"
        onCloseAutoFocus={(event) => {
          // Instead of Radix's "focus the trigger" (there is none here).
          event.preventDefault();
          openedFrom.current?.focus();
        }}
        {...(!hasDescription && { "aria-describedby": undefined })}
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

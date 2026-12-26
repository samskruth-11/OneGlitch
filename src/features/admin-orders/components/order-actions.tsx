"use client";

// OrderActions: an order's next step and "Cancel order", for a table row.
// Cancelling asks first in a dialog: it's final, the customer's order page
// will say so, and (the board only lists paid orders) the database records
// the refund and queues the refund email in the same change (migration
// refund_email), which the dialog tells the owner. The row shows the new
// status at once (optimistic, Step 40) with "Saving…" beside it, so the
// buttons already offer the step after it. Delivered, cancelled and refunded
// orders get no buttons.
//
// Every move is sent with the status the owner was looking at (`from`), so
// the database refuses it if the order has moved on since:
// - The next-step button sends the status it's drawn for.
// - The cancel dialog remembers the status it was OPENED on (`cancelFrom`).
//   The board refetches behind an open dialog, so by the time the owner
//   presses "Yes, cancel order" the row may show something else: a colleague
//   sent the order out for delivery, say. Sending the row's latest status
//   would cancel an order on the road (fixed 15 Dec 2026). The dialog
//   stays up even if the order no longer has any buttons (delivered), so the
//   press always gets an answer: the board says the order changed.
//
// Keyboard focus:
// - "Cancel order" is the dialog's trigger, so Escape or "Keep order" puts
//   focus back on it (Radix), not on <body>.
// - While a move is saving the buttons are aria-disabled, not disabled: a
//   disabled button drops keyboard focus, and the one just pressed is the
//   one focused. A press meanwhile does nothing, so a double click can't
//   send two moves.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/money";
import type { AdminOrder } from "../admin-order";
import { type DeliveryStatus, canCancel, nextStep } from "../delivery-path";

export type OrderActionsProps = {
  order: AdminOrder;
  /** The status a move is being saved to, or null. */
  moving: DeliveryStatus | null;
  /**
   * The row is on its way out (the next page is loading): the buttons
   * switch off like while saving, so a press can't land on an order that's
   * about to be replaced under the finger.
   */
  leaving?: boolean;
  /** `from`: the status the owner saw when they chose the move. */
  onMove: (to: DeliveryStatus, from: DeliveryStatus) => void;
  className?: string;
};

export function OrderActions({
  order,
  moving,
  leaving = false,
  onMove,
  className,
}: OrderActionsProps) {
  const t = useTranslations("AdminOrders");
  // The status the cancel dialog was opened on; null while it's closed.
  const [cancelFrom, setCancelFrom] = useState<DeliveryStatus | null>(null);
  // A refunded order is finished whatever its delivery says (the money went
  // back): no next step and nothing to cancel.
  const refunded = order.refund !== null;
  const next = refunded ? null : nextStep(order.status);
  const cancellable = !refunded && canCancel(order.status);
  // "saving" below also covers a row that's leaving: same look, same rule.
  const saving = moving !== null || leaving;
  if (!next && !cancellable && cancelFrom === null) return null;

  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {next && (
        <Button
          aria-disabled={saving || undefined}
          onClick={() => {
            if (!saving) onMove(next, order.status);
          }}
        >
          {t(`moveTo.${next}`)}
        </Button>
      )}

      <Dialog
        open={cancelFrom !== null}
        onOpenChange={(open) => {
          if (open && saving) return;
          setCancelFrom(open ? order.status : null);
        }}
      >
        {cancellable && (
          <DialogTrigger asChild>
            <Button variant="ghost" aria-disabled={saving || undefined}>
              {t("cancel")}
            </Button>
          </DialogTrigger>
        )}
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("cancelTitle")}</DialogTitle>
            <DialogDescription>
              {t("cancelDescription", {
                name: order.customer.name,
                total: formatPaise(order.totalPaise),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t("cancelKeep")}</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                const from = cancelFrom;
                setCancelFrom(null);
                if (from) onMove("cancelled", from);
              }}
            >
              {t("cancelConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

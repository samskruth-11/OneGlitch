"use client";

// WaitingOrders: "New orders not on this page", above the table on page 1
// of the board. Paid orders still waiting to be accepted that the page
// doesn't show, longest waiting first (waiting-orders.ts has why they
// exist: a payment recorded late sorts by its real paid time, pages down).
//
// - Nothing is drawn when there are none, which is the usual day: new
//   orders are the newest rows of page 1.
// - The rows are the board's own (OrdersTable), with the same buttons:
//   accepting one here saves like any move, and the row leaves the list
//   at the tap (it's no longer new); a refusal brings it back.
// - At most five are shown. `more`: there are others; they appear as these
//   are accepted. The board never counts them all (the read is capped).
// From props only; OrdersBoard wires it.
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { AdminOrder } from "../admin-order";
import type { DeliveryStatus } from "../delivery-path";
import type { WaitingElsewhere } from "../waiting-orders";
import { OrdersTable } from "./orders-table";

export type WaitingOrdersProps = WaitingElsewhere & {
  /** Order id → the status a move is being saved to. */
  moving: Readonly<Record<string, DeliveryStatus>>;
  /** `from`: the status the owner saw when they chose the move. */
  onMove: (order: AdminOrder, to: DeliveryStatus, from: DeliveryStatus) => void;
};

export function WaitingOrders({
  orders,
  more,
  moving,
  onMove,
}: WaitingOrdersProps) {
  const t = useTranslations("AdminOrders.waiting");
  const headingId = useId();
  if (orders.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-lg font-semibold">
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <OrdersTable
        label={t("tableLabel")}
        orders={orders}
        firstOnPage={0}
        total={orders.length}
        moving={moving}
        onMove={onMove}
      />
      {more && <p className="text-sm text-muted-foreground">{t("more")}</p>}
    </section>
  );
}

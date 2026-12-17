"use client";

// OrderRowCells: one order's cells in the orders table, from props only
// (OrdersTable gives each row its position and its role="row").
//
// Laptop (lg): Order · Deliver to · Items · Total · Status · Next step.
// Tablet (md): the same without "Deliver to"; the address moves under the
// customer, so the owner still sees where it goes. The address is always
// shown in full, however many lines (up to 500 characters from checkout).
// So is the list of items (up to 50 lines): it's the packing list, and the
// row is the only place the owner reads it. The row grows instead.
// Phone: the cells stack, like a card (the table's grid starts at md).
// The placed time is rendered on the server too (the first rows): see
// order-status-view.tsx for why it has suppressHydrationWarning.
import { Phone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { localize } from "@/features/catalog/catalogue";
import { Price } from "@/features/catalog/components/price";
import { orderReference } from "@/features/checkout/order-reference";
import { formatMobile } from "@/lib/phone";
import type { AdminOrder } from "../admin-order";
import type { DeliveryStatus } from "../delivery-path";
import { placedTime } from "../orders-table";
import { OrderActions } from "./order-actions";
import { StatusBadge } from "./status-badge";

export type OrderRowCellsProps = {
  order: AdminOrder;
  /** The status a move is being saved to, or null. */
  moving: DeliveryStatus | null;
  /** The next page is loading: this row's buttons are switched off. */
  leaving?: boolean;
  /** `from`: the status the owner saw when they chose the move. */
  onMove: (to: DeliveryStatus, from: DeliveryStatus) => void;
};

export function OrderRowCells({
  order,
  moving,
  leaving,
  onMove,
}: OrderRowCellsProps) {
  const t = useTranslations("AdminOrders");
  const locale = useLocale();
  const name = order.customer.name;

  return (
    <>
      <div role="cell" className="flex min-w-0 basis-full flex-col gap-0.5">
        <span className="text-base font-medium">{name}</span>
        <span
          suppressHydrationWarning
          className="text-sm text-muted-foreground tabular-nums"
        >
          {orderReference(order.id)}
          {" · "}
          {placedTime(order.placedAt, locale)}
        </span>
        <a
          href={`tel:+91${order.customer.phone}`}
          className="flex w-fit items-center gap-2 rounded-sm py-1 text-sm font-medium tabular-nums underline-offset-4 hover:underline"
        >
          <Phone aria-hidden className="size-4" />
          {/* The name includes the visible number (voice control users say
              what they see): "Call Asha Rao, 98765 43210". */}
          <span className="sr-only">{t("call", { name })},</span>{" "}
          {formatMobile(order.customer.phone)}
        </a>
        {/* Whole, never clamped: it's where the owner delivers, and nothing
            else shows it. The row grows; break-words keeps one
            long unbroken word inside its column. */}
        <span className="text-sm break-words whitespace-pre-line text-muted-foreground lg:hidden">
          {order.address}
        </span>
      </div>

      <div
        role="cell"
        className="hidden min-w-0 text-sm break-words whitespace-pre-line text-body lg:block"
      >
        {order.address}
      </div>

      <div role="cell" className="min-w-0 basis-full text-sm">
        {/* Every line, never "+ 2 more items": a line the owner can't see
            is an item left out of the bag. */}
        <ul role="list" className="flex flex-col gap-0.5">
          {order.lines.map((line, index) => (
            <li key={index} className="break-words">
              {t("line", {
                quantity: line.quantity,
                name: localize(line.name, locale),
              })}
            </li>
          ))}
        </ul>
      </div>

      <div role="cell" className="md:text-right">
        <Price paise={order.totalPaise} size="md" />
      </div>

      {/* The badge already shows the move (optimistic, Step 40); while it's
          saving, say so. The answer comes as a toast (a live region). */}
      <div role="cell" className="flex flex-wrap items-center gap-2">
        <StatusBadge status={order.status} />
        {moving && (
          <span className="text-sm text-muted-foreground">{t("moving")}</span>
        )}
      </div>

      <div role="cell" className="basis-full">
        {/* Stacked from md, so the column has one fixed width. */}
        <OrderActions
          order={order}
          moving={moving}
          leaving={leaving}
          onMove={onMove}
          className="md:flex-col md:items-stretch"
        />
      </div>
    </>
  );
}

"use client";

// OrdersTable: one page of orders (10) in a table (item 10, 14 Dec 2026;
// before, every loaded order in one virtualised table, Step 39).
//
// - Built from divs with table roles, one CSS grid per row with the same
//   template as the header, so the columns line up and a phone can stack
//   each row like a card (the grid starts at md). No track is `auto`, or a
//   row with longer buttons would get different columns from the next.
// - Screen readers: aria-rowcount is the whole list, aria-rowindex each
//   row's place in it ("row 23 of 10,004"), so the page is placed in the
//   list as a whole (orders-table.ts).
// - `loadingNext`: the previous page stays on screen while the next one loads
//   (the board's changingPage), marked busy with a thin bar along the
//   top (not faded: faded text would fail AA contrast), so the layout
//   doesn't jump and the owner sees something is happening.
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { AdminOrder } from "../admin-order";
import type { DeliveryStatus } from "../delivery-path";
import { ariaRowCount, ariaRowIndex } from "../orders-table";
import { OrderRowCells } from "./order-row";

export const TABLE_COLUMNS = cn(
  "md:grid md:items-start md:gap-x-4",
  "md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_5.5rem_7.5rem_13rem]",
  "lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_6rem_8rem_13rem]",
);

export type OrdersTableProps = {
  /** The table's name for screen readers (default: the page of paid orders). */
  label?: string;
  orders: AdminOrder[];
  /** The 0-based place of the page's first order in the whole list. */
  firstOnPage: number;
  /** Every order up to the pin (aria-rowcount). */
  total: number;
  /** The next page is loading: these rows are the previous page. */
  loadingNext?: boolean;
  /** Order id → the status a move is being saved to. */
  moving: Readonly<Record<string, DeliveryStatus>>;
  /** `from`: the status the owner saw when they chose the move. */
  onMove: (order: AdminOrder, to: DeliveryStatus, from: DeliveryStatus) => void;
};

export function OrdersTable({
  label,
  orders,
  firstOnPage,
  total,
  loadingNext = false,
  moving,
  onMove,
}: OrdersTableProps) {
  const t = useTranslations("AdminOrders");
  return (
    <div
      role="table"
      aria-label={label ?? t("tableLabel")}
      aria-rowcount={ariaRowCount(total)}
      aria-busy={loadingNext || undefined}
      className="relative overflow-hidden rounded-lg border bg-card text-card-foreground"
    >
      {loadingNext && (
        // Not faded rows: that would drop the text below AA contrast.
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-0.5 bg-brand motion-safe:animate-pulse"
        />
      )}
      <div role="rowgroup" className="sr-only md:not-sr-only">
        <div
          role="row"
          aria-rowindex={1}
          className={cn(
            TABLE_COLUMNS,
            "border-b px-5 py-3 text-sm font-medium text-muted-foreground",
          )}
        >
          <span role="columnheader">{t("columns.order")}</span>
          <span role="columnheader" className="hidden lg:block">
            {t("columns.deliverTo")}
          </span>
          <span role="columnheader">{t("columns.items")}</span>
          <span role="columnheader" className="md:text-right">
            {t("columns.total")}
          </span>
          <span role="columnheader">{t("columns.status")}</span>
          <span role="columnheader">{t("columns.actions")}</span>
        </div>
      </div>

      <div role="rowgroup">
        {orders.map((order, index) => (
          <div
            key={order.id}
            data-order-id={order.id}
            role="row"
            aria-rowindex={ariaRowIndex(firstOnPage, index)}
            className={cn(
              TABLE_COLUMNS,
              "flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4",
              index > 0 && "border-t",
            )}
          >
            <OrderRowCells
              order={order}
              moving={moving[order.id] ?? null}
              leaving={loadingNext}
              onMove={(to, from) => onMove(order, to, from)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

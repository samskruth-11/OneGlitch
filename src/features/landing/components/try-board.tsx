"use client";

// TryBoard: the "Try it" order board in the landing page's owners section.
// A visitor moves the first order along (Accept order → Mark as packed →
// Send out for delivery → Mark as delivered → Start again) with the real
// board's words and its step rule (moveAlong → nextStep). Held in this
// component's state only: never a real order, nothing is sent or saved.
//
// - Its words arrive as props from the Server Component above it, so no
//   message bundle ships to the browser for the landing page.
// - Each move swaps the status badge for a new one (its key is the status),
//   which plays the badge's "bump" once; a status line (role="status")
//   says what changed, for a screen reader. Focus stays on the button.
// - A table from 640px; below that a list of the first three orders, so
//   nothing scrolls sideways on a phone. Both are in the HTML; CSS shows one.
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  type DeliveryStatus,
  type ForwardStatus,
  nextStep,
} from "@/features/admin-orders/delivery-path";
import { STATUS_BADGE } from "@/features/admin-orders/status-badge-variant";
import { cn } from "@/lib/cn";
import { moveAlong } from "../sample-board";

export type TryBoardRow = {
  number: number;
  /** "No. 4821", in the page's language. */
  numberLabel: string;
  placedAt: string;
  items: string;
  /** Already formatted: "₹215". */
  total: string;
  status: DeliveryStatus;
};

export type TryBoardProps = {
  /** Newest first; the first one is the one the visitor moves. */
  rows: TryBoardRow[];
  labels: {
    title: string;
    live: string;
    columns: Record<"order" | "placed" | "items" | "total" | "status", string>;
    status: Record<DeliveryStatus, string>;
    moveTo: Record<ForwardStatus, string>;
    startAgain: string;
    /** What the status line says once the first order reaches each status. */
    announce: Record<DeliveryStatus, string>;
  };
};

const PHONE_ROWS = 3;
const cell = "px-2 py-3.5 align-middle";

export function TryBoard({ rows, labels }: TryBoardProps) {
  const [status, setStatus] = useState(rows[0]?.status ?? "placed");
  const [moved, setMoved] = useState(false);
  const next = nextStep(status);

  const statusOf = (index: number, row: TryBoardRow) =>
    index === 0 ? status : row.status;

  const badge = (index: number, row: TryBoardRow) => {
    const current = statusOf(index, row);
    return (
      <Badge
        // A new badge on each move, so its bump plays once.
        key={index === 0 ? current : undefined}
        variant={STATUS_BADGE[current]}
        className={cn(index === 0 && moved && "animate-bump")}
      >
        {labels.status[current]}
      </Badge>
    );
  };

  const action = (
    <Button
      variant="outline"
      onClick={() => {
        setStatus(moveAlong);
        setMoved(true);
      }}
    >
      {next ? labels.moveTo[next] : labels.startAgain}
    </Button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-lg border bg-popover text-popover-foreground">
        <div className="flex items-center justify-between gap-4 border-b px-5 py-4">
          <p className="font-display text-display-sm">{labels.title}</p>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden className="size-2 rounded-full bg-brand" />
            {labels.live}
          </p>
        </div>

        <table className="hidden w-full text-sm tabular-nums sm:table">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-3 pr-2 pl-5 font-medium">
                {labels.columns.order}
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                {labels.columns.placed}
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                {labels.columns.items}
              </th>
              <th scope="col" className="px-2 py-3 text-right font-medium">
                {labels.columns.total}
              </th>
              <th scope="col" className="py-3 pr-5 pl-4 font-medium">
                {labels.columns.status}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.number} className="border-t">
                <th
                  scope="row"
                  className={cn(cell, "pl-5 text-left font-medium")}
                >
                  {row.number}
                </th>
                <td className={cn(cell, "whitespace-nowrap text-body")}>
                  {row.placedAt}
                </td>
                <td className={cn(cell, "text-body")}>{row.items}</td>
                <td className={cn(cell, "text-right")}>{row.total}</td>
                <td className="py-1.5 pr-5 pl-4">
                  <div className="flex items-center justify-between gap-3">
                    {badge(index, row)}
                    {index === 0 && action}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <ul className="sm:hidden">
          {rows.slice(0, PHONE_ROWS).map((row, index) => (
            <li
              key={row.number}
              className="flex flex-col gap-1.5 border-t px-5 py-4 first:border-t-0"
            >
              <p className="flex justify-between font-medium tabular-nums">
                <span>{row.numberLabel}</span>
                <span>{row.total}</span>
              </p>
              <p className="text-sm text-body">
                {row.placedAt}. {row.items}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {badge(index, row)}
                {index === 0 && action}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {moved ? labels.announce[status] : ""}
      </p>
    </div>
  );
}

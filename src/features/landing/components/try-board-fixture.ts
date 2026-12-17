// TryBoard's props as the landing page builds them, for its test and
// stories: the real words from en.json, so they check what a visitor sees.
import messages from "@/features/i18n/messages/en.json";
import { formatPaise } from "@/lib/money";
import { SAMPLE_BOARD } from "../sample-board";
import type { TryBoardProps } from "./try-board";

const { status, moveTo } = messages.AdminOrders;

export const tryBoardFixture: TryBoardProps = {
  rows: SAMPLE_BOARD.map((order) => ({
    number: order.number,
    numberLabel: `No. ${order.number}`,
    placedAt: order.placedAt,
    items: order.items,
    total: formatPaise(order.paise),
    status: order.status,
  })),
  labels: {
    title: "Kesari Oven orders",
    live: "Live",
    columns: {
      order: "Order",
      placed: "Placed",
      items: "Items",
      total: "Total",
      status: "Status",
    },
    status,
    moveTo,
    startAgain: "Start again",
    announce: {
      placed: "Order 4821 is New again.",
      confirmed: "Order 4821 is now Accepted.",
      packed: "Order 4821 is now Packed.",
      out_for_delivery: "Order 4821 is now Out for delivery.",
      delivered: "Order 4821 is now Delivered.",
      cancelled: "Order 4821 is now Cancelled.",
    },
  },
};

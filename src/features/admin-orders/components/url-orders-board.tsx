"use client";

// The board on the orders route: the page comes from the URL (`?before=`
// or `?after=`, board-cursor.ts), so Back, Forward, refresh and a shared
// link land on the same page. Changing page uses the History API directly:
// the URL changes without a server round trip (the board fetches the page
// itself), and Next.js keeps useSearchParams in step, Back and Forward
// included. A page that turned out to be page 1 (a Previous page at the
// newest orders) replaces its history entry instead of adding one.
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import {
  AFTER_PARAM,
  BEFORE_PARAM,
  type BoardCursor,
  cursorSearch,
  parseCursor,
} from "../board-cursor";
import { OrdersBoard, type OrdersBoardProps } from "./orders-board";

export function UrlOrdersBoard(
  props: Omit<OrdersBoardProps, "cursor" | "href" | "onPage">,
) {
  const params = useSearchParams();
  const pathname = usePathname();
  const cursor = parseCursor(params.get(BEFORE_PARAM), params.get(AFTER_PARAM));
  const href = (to: BoardCursor | null) =>
    `${pathname}${cursorSearch(to, params.toString())}`;
  // The same function on every render: the board's "back to page 1" effect
  // depends on it, and a new one each render would run it again each time.
  const onPage = useCallback(
    (to: BoardCursor | null, { replace = false } = {}) => {
      const search = cursorSearch(to, window.location.search);
      const url = search || window.location.pathname;
      if (replace) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [],
  );
  return <OrdersBoard {...props} cursor={cursor} href={href} onPage={onPage} />;
}

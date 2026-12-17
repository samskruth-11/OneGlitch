"use client";

// The board on the orders route: the page comes from the URL (?page=3),
// so Back, Forward, refresh and a shared link land on the same page.
// Changing page uses the History API directly: the URL changes without a
// server round trip (the board fetches the page itself), and Next.js keeps
// useSearchParams in step, Back and Forward included.
import { usePathname, useSearchParams } from "next/navigation";
import { PAGE_PARAM, pageSearch, parsePage } from "../order-pages";
import { OrdersBoard, type OrdersBoardProps } from "./orders-board";

export function UrlOrdersBoard(
  props: Omit<OrdersBoardProps, "page" | "href" | "onPage">,
) {
  const params = useSearchParams();
  const pathname = usePathname();
  const page = parsePage(params.get(PAGE_PARAM));
  const href = (to: number) =>
    `${pathname}${pageSearch(to, params.toString())}`;
  function onPage(to: number) {
    const search = pageSearch(to, window.location.search);
    window.history.pushState(null, "", search || window.location.pathname);
  }
  return <OrdersBoard {...props} page={page} href={href} onPage={onPage} />;
}

"use client";

// OrdersBoard: a shop's paid orders, newest paid first, kept live (Step
// 32), in pages of 10 (keyset paging by paid time: board-cursor.ts).
// useShopOrders keeps the page on screen current; useMoveDelivery saves a
// move. The page's cursor lives in the URL: UrlOrdersBoard
// (url-orders-board.tsx) reads it and changes it; stories pass `cursor`
// and `onPage` themselves. The smaller pieces are in board-parts.tsx.
//
// What the owner sees, top to bottom:
// - BoardStatus: how fresh the page is ("Live…", "Not connected…" with
//   "Check now"); on later pages, new orders don't push the rows along (a
//   page is anchored to an order): it says how many came in, with "Show
//   newest".
// - WaitingOrders, on page 1 and only when there are any: new orders
//   (paid, not yet accepted) that the page doesn't show, longest waiting
//   first. An order whose payment was recorded late sorts by its real paid
//   time, pages down; this is where the owner meets it.
// - The page's table, or: a skeleton (nothing to show yet), PageFailed
//   ("Try again"), the empty state (no orders yet), or PastTheEnd (a link
//   past the oldest order, with "Back to newest").
// - Or, alone on the page, SignedOut: the session ended while the board
//   was open, so the orders are put away and "Sign in again" is offered.
// - The pagination: "Showing 21–30 of N", Newest, Previous, Next. While
//   the next page loads, the previous one stays, with a bar along its top.
// - A Previous page that reached the newest orders becomes page 1 (its
//   history entry replaced), so the owner lands on the live page.
// - Toasts for a saved move ("Asha Rao's order: Packed", gone in 4 s) or a
//   refusal (stays until "OK").
// Only the status line, "Showing…" and the toasts are live regions:
// announcing every row would interrupt a screen reader user mid-task.
import { Inbox } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "@/components/ui/toaster";
import type { AdminOrder, MoveRefusal } from "../admin-order";
import { type BoardCursor, showingRange } from "../board-cursor";
import type { DeliveryStatus } from "../delivery-path";
import { MoveRefused, useMoveDelivery } from "../use-move-delivery";
import {
  type InitialBoard,
  type ShopOrdersDeps,
  realShopOrdersDeps,
} from "../shop-orders-deps";
import { useShopOrders } from "../use-shop-orders";
import {
  BoardStatus,
  PageFailed,
  PastTheEnd,
  SignedOut,
  TableSkeleton,
} from "./board-parts";
import { OrdersPagination } from "./orders-pagination";
import { OrdersTable } from "./orders-table";
import { WaitingOrders } from "./waiting-orders";

export type OrdersBoardProps = {
  shopId: string;
  topic: string;
  /** The page to show (from the URL): null for page 1. */
  cursor: BoardCursor | null;
  /** The link to a page, for the pagination's hrefs (null: page 1). */
  href: (to: BoardCursor | null) => string;
  /**
   * Show another page (a plain click on a page link). `replace`: this page
   * turned out to be page 1; take its place in the history.
   */
  onPage: (to: BoardCursor | null, options?: { replace?: boolean }) => void;
  initial: InitialBoard;
  /** Fakes for stories and tests. */
  deps?: ShopOrdersDeps;
};

export function OrdersBoard({
  shopId,
  topic,
  cursor,
  href,
  onPage,
  initial,
  deps = realShopOrdersDeps,
}: OrdersBoardProps) {
  const t = useTranslations("AdminOrders");
  const board = useShopOrders({ shopId, topic, cursor, initial, deps });
  const mover = useMoveDelivery(shopId, board.refreshBoard, deps);
  const [moving, setMoving] = useState<Record<string, DeliveryStatus>>({});
  const top = useRef<HTMLDivElement>(null);

  // Why a move didn't happen. It stays until the owner presses "OK": the
  // reasons run to 26 words and the usual 4 s wasn't long enough to read
  // them, and nothing else on the page says it.
  function refuse(reason: MoveRefusal | "offline") {
    toast.error(t(`refused.${reason}`), {
      duration: Infinity,
      action: { label: t("dismiss"), onClick: () => {} },
    });
  }

  // The row shows the new status at once (use-move-delivery.ts); this adds
  // the "Saving…" state while it's on its way, and a toast for the answer.
  // A refusal has already been rolled back when the toast says why.
  //
  // Two cases start nothing at all:
  // - Offline: nothing is kept for later either; the owner is told, and
  //   taps again once connected (decided 15 Dec 2026).
  // - `from` (what the owner saw when they chose) is no longer the row's
  //   status: the cancel dialog was open while the board refetched behind
  //   it. The database would refuse it too (the `from` filter); saying so
  //   here skips the flash of a status that's about to be taken back.
  async function move(
    order: AdminOrder,
    to: DeliveryStatus,
    from: DeliveryStatus,
  ) {
    const orderId = order.id;
    const name = order.customer.name;
    if (!deps.isOnline()) return refuse("offline");
    if (order.status !== from) return refuse("stale");
    setMoving((m) => ({ ...m, [orderId]: to }));
    try {
      await mover.mutateAsync({ orderId, from, to });
      toast(t("moved", { name, status: t(`status.${to}`) }));
    } catch (error) {
      refuse(error instanceof MoveRefused ? error.reason : "failed");
    } finally {
      setMoving((m) => {
        const rest = { ...m };
        delete rest[orderId];
        return rest;
      });
    }
  }

  // The pagination sits under the table: bring the table's top back into
  // view for the new page. Focus stays on the link pressed, so pressing
  // Next again works.
  function goTo(to: BoardCursor | null) {
    const box = top.current;
    if (box && box.getBoundingClientRect().top < 0) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)");
      box.scrollIntoView({ behavior: still.matches ? "auto" : "smooth" });
    }
    onPage(to);
  }

  // A Previous page with no more than 10 orders above it is page 1: show
  // the live page, in this page's place in the history.
  const { atTop } = board;
  useEffect(() => {
    if (atTop) onPage(null, { replace: true });
  }, [atTop, onPage]);

  const range = showingRange(board.first, board.orders.length, board.total);
  const pastEnd =
    !board.loading && board.orders.length === 0 && board.view !== null;

  // Not over a page that failed to load: its error is what to read first,
  // and "Try again" brings the list back with the page.
  const showWaiting = !board.failed && board.waiting.orders.length > 0;

  // The session ended: nothing of the orders stays on screen.
  if (board.signedOut) return <SignedOut returnTo={href(cursor)} />;

  return (
    <div ref={top} className="flex scroll-mt-4 flex-col gap-6">
      <BoardStatus
        connection={board.connection}
        updateFailed={board.updateFailed}
        checking={board.checking}
        onCheckNow={board.refresh}
        newer={board.newer}
        newestHref={href(null)}
        onShowNewest={() => goTo(null)}
        waitingElsewhere={showWaiting}
      />
      {showWaiting && (
        <WaitingOrders
          {...board.waiting}
          moving={moving}
          onMove={(order, to, from) => void move(order, to, from)}
        />
      )}
      {board.failed ? (
        <PageFailed checking={board.checking} onRetry={board.refresh} />
      ) : board.loading ? (
        <TableSkeleton label={t("loading")} />
      ) : board.total === 0 ? (
        <EmptyState
          icon={<Inbox />}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
        />
      ) : pastEnd ? (
        <PastTheEnd href={href(null)} onGo={() => goTo(null)} />
      ) : (
        <>
          <OrdersTable
            orders={board.orders}
            firstOnPage={board.first - 1}
            total={board.total}
            loadingNext={board.changingPage}
            moving={moving}
            onMove={(order, to, from) => void move(order, to, from)}
          />
          {(board.newerPage || board.olderPage) && (
            <OrdersPagination
              range={range}
              total={board.total}
              newer={board.newerPage}
              older={board.olderPage}
              href={href}
              onPage={goTo}
            />
          )}
        </>
      )}
    </div>
  );
}

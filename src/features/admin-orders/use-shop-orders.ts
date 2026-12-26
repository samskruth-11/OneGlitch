"use client";

// Keeping the page of the orders board on screen current (pages of 10,
// newest paid first, keyset paging: board-cursor.ts).
//
// useShopOrders, in order:
//   1. The page arrives with the page the server read (`initial`, for the
//      URL's cursor), shown at once; it counts as fresh for 10 s.
//   2. `cursor` comes from the URL. When it changes (Next, Previous, Back,
//      Forward), the view follows. Each view is its own query; the previous
//      page stays on screen, with a bar, until the next one arrives
//      (placeholderData), and the pages either side are fetched ahead, so
//      Next and Previous are usually instant. A later page is anchored to
//      an order, so new orders never shift its rows.
//   3. The hook joins the shop's private Realtime topic. Each successful
//      join (a rejoin too) and each "changed" ping refetches the page on
//      screen (other cached pages are marked stale and refetch when shown);
//      pings in a burst share one refetch a second (PING_SPACING_MS).
//      On page 1 a new order appears on top; on a later page the rows stay
//      and `newer` counts arrivals: the shop's unrefunded paid orders
//      (total minus refunded, read with every page) now, minus the same
//      number when the owner left page 1 (`seenUnrefunded`). It doesn't
//      depend on paid times, so a capture recorded late still counts; a
//      late capture refunded at once doesn't. A Previous page that has
//      reached the newest orders says `atTop`: the board shows page 1.
//   4. While not connected it refetches every 30 s, and when the owner
//      comes back to the tab or the network returns.
//   5. While a move is saving (use-move-delivery.ts, optimistic), no
//      read starts: it would read the row before the move commits and
//      flip it back on screen. That includes a page change: the page query
//      is switched off while saving, so going back to a cached page (or
//      on to a new one) shows what's cached, or the page before, until
//      every move has settled; then the reads run. Refreshes asked for
//      meanwhile are held, and one runs once every move has settled.
//   6. If a read is refused because nobody is signed in any more
//      (SessionEnded, orders-api.ts), `signedOut` is set: the board hides
//      the orders and offers "Sign in again"; nothing is retried or polled.
//   7. Signing out in another tab doesn't wait for a read: when another
//      tab says so, when this one is shown or focused again
//      (session-hint.ts), and each time the board itself is shown (Back
//      to a page Next.js kept), the hook asks the browser's own copy of
//      the session. None → the
//      same `signedOut`, the shop's pages are dropped from the cache, and
//      no read starts again. "Can't tell" changes nothing.
//   8. The read of page 1 also brings the shop's paid orders still "New",
//      wherever they sort. `waiting` is the ones page 1 doesn't show
//      (waiting-orders.ts): an order whose payment was recorded late
//      sorts by its real paid time, pages down, and this is where the
//      owner sees it. It is kept current by the same refetches as the
//      rows, and a move changes it with them. Empty on later pages.
// What can go wrong: a refetch fails → the orders on screen stay, and
// `updateFailed` lets the board say so with a "Check now" button. A page
// that never loaded fails → `failed`, with "Try again".
import {
  keepPreviousData,
  useIsMutating,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type BoardCursor, cursorKey, pageTargets } from "./board-cursor";
import type { PaidPage } from "./board-read";
import { SessionEnded } from "./orders-api";
import {
  type InitialBoard,
  type ShopOrdersDeps,
  moveKey,
  pageKey,
  realShopOrdersDeps,
  shopOrdersKey,
} from "./shop-orders-deps";
import { type WaitingElsewhere, waitingElsewhere } from "./waiting-orders";

export const FALLBACK_INTERVAL_MS = 30_000;
/** At most one refresh from Realtime pings in this long. */
export const PING_SPACING_MS = 1_000;
const FRESH_FOR_MS = 10_000;

const NONE_WAITING: WaitingElsewhere = { orders: [], more: false };

/** The shop's paid orders that weren't refunded, as a page read them. */
const unrefunded = (page: PaidPage) => page.total - page.refunded;

export type Connection = "connecting" | "live" | "offline";

type Options = {
  shopId: string;
  /** The shop's Realtime topic ('shop:<id>', from the server). */
  topic: string;
  /** The page in the URL: null for page 1. */
  cursor: BoardCursor | null;
  initial: InitialBoard;
  deps?: ShopOrdersDeps;
};

export function useShopOrders({
  shopId,
  topic,
  cursor,
  initial,
  deps = realShopOrdersDeps,
}: Options) {
  const queryClient = useQueryClient();
  const [connection, setConnection] = useState<Connection>("connecting");
  // Read now (callbacks) and rendered (the interval).
  const movesSaving = useIsMutating({ mutationKey: moveKey(shopId) }) > 0;
  const moveSavingNow = useCallback(
    () => queryClient.isMutating({ mutationKey: moveKey(shopId) }) > 0,
    [queryClient, shopId],
  );

  // Step 2: the view follows the URL's cursor. Set while rendering (React's
  // "adjust state when a prop changes"), so the new page's query starts in
  // this same render, with the page it's leaving still in the cache.
  const [view, setView] = useState<BoardCursor | null>(initial.cursor);
  // The shop's unrefunded paid orders when the owner left page 1, for
  // "N new orders" on later pages. A later page opened directly takes the
  // server's read of it; so does one reached when page 1 wasn't cached any
  // more (its first read, below).
  const [seenUnrefunded, setSeenUnrefunded] = useState<number | null>(
    initial.cursor ? unrefunded(initial.data) : null,
  );
  // The server's read seeds the first view only. Once the board has left
  // it, that read is minutes old: if the cache has since dropped the entry
  // (5 minutes unused), coming back must read the page again, not rebuild
  // it from the first read as if it were fresh.
  const [leftFirstView, setLeftFirstView] = useState(false);
  if (cursorKey(cursor) !== cursorKey(view)) {
    if (!cursor) setSeenUnrefunded(null);
    else if (!view) {
      const page1 = queryClient.getQueryData<PaidPage>(pageKey(shopId, null));
      setSeenUnrefunded(page1 ? unrefunded(page1) : null);
    }
    setView(cursor);
    if (!leftFirstView) setLeftFirstView(true);
  }

  // Step 7: the session ended in another tab (or while this one slept).
  const [endedElsewhere, setEndedElsewhere] = useState(false);
  const { hasSession, watchSession } = deps;
  useEffect(() => {
    let watching = true;
    const check = () => {
      void hasSession().then((has) => {
        if (!watching || has !== false) return;
        setEndedElsewhere(true);
        // Names, phones and addresses: not kept after the owner has gone.
        queryClient.removeQueries({ queryKey: shopOrdersKey(shopId) });
      });
    };
    const stop = watchSession(check);
    // And once each time the board is shown: Next.js keeps a page you
    // leave, hidden, and shows it again as it was on Back. Signed out in
    // this tab meanwhile, it must not come back with the orders.
    check();
    return () => {
      watching = false;
      stop();
    };
  }, [hasSession, watchSession, queryClient, shopId]);

  const isInitial =
    !endedElsewhere &&
    !leftFirstView &&
    cursorKey(view) === cursorKey(initial.cursor);
  const fetchPage = deps.fetchPage;
  const query = useQuery({
    queryKey: pageKey(shopId, view),
    // signal: when this read is dropped (a newer one, a move starting),
    // its request is aborted too.
    queryFn: ({ signal }) => fetchPage(shopId, view, signal),
    initialData: isInitial ? initial.data : undefined,
    // Dated when the server read it, not "now": if this board is mounted
    // again later from the same server answer (Back from another page), the
    // read is minutes old and must be refetched at once, not shown as fresh
    // for another 10 s (the BUGS 2026-12-14 lesson).
    initialDataUpdatedAt: isInitial ? Date.parse(initial.openedAt) : undefined,
    // Signed out: nothing is read again, and no earlier page is held up.
    // A move saving: no read either (step 5), page changes included; the
    // query starts again when the moves have settled.
    enabled: !endedElsewhere && !movesSaving,
    placeholderData: endedElsewhere ? undefined : keepPreviousData,
    // One quiet retry (a blip), then the board says so with "Try again":
    // the default three, with back-off, kept the owner waiting ~7 s. None
    // when the session has ended: asking again can't help.
    retry: (failures, error) =>
      !(error instanceof SessionEnded) && failures < 1,
    staleTime: FRESH_FOR_MS,
    refetchInterval: (q) =>
      connection === "live" ||
      movesSaving ||
      q.state.error instanceof SessionEnded
        ? false
        : FALLBACK_INTERVAL_MS,
    refetchOnWindowFocus: () => !moveSavingNow(),
    refetchOnReconnect: () => !moveSavingNow(),
  });
  // Steps 6 and 7: nobody is signed in any more. The board puts the
  // orders away.
  const signedOut = endedElsewhere || query.error instanceof SessionEnded;

  // "Bring the page up to date", safe to call at any moment: held while a
  // move is saving (step 5), then run once every move has settled. Marks
  // every cached page stale; only the one on screen refetches now.
  const refetchAfterMoves = useRef(false);
  /** The same, as a promise that settles when the read it started has. */
  const refreshAndWait = useCallback((): Promise<void> => {
    if (moveSavingNow()) {
      refetchAfterMoves.current = true;
      return Promise.resolve();
    }
    return queryClient.invalidateQueries({ queryKey: shopOrdersKey(shopId) });
  }, [queryClient, shopId, moveSavingNow]);
  const refreshBoard = useCallback(() => {
    void refreshAndWait();
  }, [refreshAndWait]);

  useEffect(() => {
    if (!movesSaving && refetchAfterMoves.current) {
      refetchAfterMoves.current = false;
      refreshBoard();
    }
  }, [movesSaving, refreshBoard]);

  // Pings are spaced out (step 3): the first refreshes at once; any that
  // follow within PING_SPACING_MS become one refresh at the end of it. A
  // busy shop pings several times a second (each order is a few row
  // changes), and each refresh is a read with an exact count: without this
  // a newer ping kept dropping the previous read before it could land.
  // And a ping never restarts a read that a ping started: on
  // a slow connection a read takes longer than the spacing, and restarting
  // it every second meant none ever landed (found in a code review). A
  // ping that arrives while such a read is running asks for one more read
  // when it has settled, so the last change is never missed.
  const { subscribe } = deps;
  useEffect(() => {
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let reading = false;
    let again = false;
    let left = false;
    const onPing = () => {
      if (reading) {
        again = true;
        return;
      }
      if (timer) return; // one is already on its way
      const wait = last + PING_SPACING_MS - Date.now();
      if (wait <= 0) refreshNow();
      else timer = setTimeout(refreshNow, wait);
    };
    const refreshNow = () => {
      timer = null;
      last = Date.now();
      reading = true;
      void refreshAndWait().finally(() => {
        reading = false;
        if (again && !left) {
          again = false;
          onPing();
        }
      });
    };
    const leave = subscribe(topic, {
      onChanged: onPing,
      onConnection: (connected) => {
        setConnection(connected ? "live" : "offline");
        if (connected) refreshBoard();
      },
    });
    return () => {
      left = true;
      if (timer) clearTimeout(timer);
      leave();
    };
  }, [subscribe, topic, refreshBoard, refreshAndWait]);

  // This page's own data, not the previous page held on screen.
  const data = query.isPlaceholderData ? undefined : query.data;
  // Kept while the data is: TanStack Query hands back the same object when
  // a refetch changed nothing, so the prefetch below doesn't run again.
  const targets = useMemo(() => (data ? pageTargets(data) : null), [data]);
  // A later page reached when page 1 wasn't cached any more: its first
  // read is where "N new orders" counts from (set while rendering, as the
  // view is above).
  if (view && seenUnrefunded === null && data) {
    setSeenUnrefunded(unrefunded(data));
  }

  // Fetch the pages either side ahead (step 2), once this one is the real
  // thing and nothing is saving. Page 1 needs no fetching ahead: it is
  // where the owner came from, or the server read it.
  useEffect(() => {
    if (movesSaving || !targets) return;
    for (const to of [targets.older?.to, targets.newer?.to]) {
      if (!to) continue;
      void queryClient.prefetchQuery({
        queryKey: pageKey(shopId, to),
        queryFn: ({ signal }) => fetchPage(shopId, to, signal),
        staleTime: FRESH_FOR_MS,
      });
    }
  }, [targets, movesSaving, queryClient, shopId, fetchPage]);

  const shown = signedOut ? undefined : query.data;
  const total = shown?.total ?? 0;
  const shownTargets = shown ? pageTargets(shown) : null;
  // Step 8. From the page on screen (the previous one while the next
  // loads), so the list and the rows always come from one read.
  const waiting = useMemo(
    () =>
      shown ? waitingElsewhere(shown.waiting, shown.orders) : NONE_WAITING,
    [shown],
  );
  return {
    view,
    orders: shown?.orders ?? [],
    /** On page 1: new orders the page doesn't show (step 8). */
    waiting,
    /** The shop's paid orders: "of N". */
    total,
    /** The 1-based place of the page's first order. */
    first: shown?.first ?? 1,
    /** Previous and Next (null at either end). */
    newerPage: shownTargets?.newer ?? null,
    olderPage: shownTargets?.older ?? null,
    /** Unrefunded orders that arrived since the owner left page 1 (0 on page 1). */
    newer:
      view && shown && seenUnrefunded !== null
        ? Math.max(0, unrefunded(shown) - seenUnrefunded)
        : 0,
    /** A Previous page that reached the newest orders: show page 1. */
    atTop: data?.atTop ?? false,
    /** Nothing to show yet (the first visit to a page, no page before). */
    loading: shown === undefined && query.isPending,
    /** The page on screen is the previous one, while this one loads. */
    changingPage: query.isPlaceholderData,
    /** This page never loaded. */
    failed: query.isError && (shown === undefined || query.isPlaceholderData),
    connection,
    /** The session ended while the board was open: show "Sign in again". */
    signedOut,
    updateFailed: query.isRefetchError && !query.isPlaceholderData,
    checking: query.isFetching && !query.isPlaceholderData,
    movesSaving,
    /** "Check now" and "Try again": held like any refetch while saving. */
    refresh: refreshBoard,
    /** For changes made here (a move): see refreshBoard above. */
    refreshBoard,
  };
}

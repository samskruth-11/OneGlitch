"use client";

// Keeping the page of the orders board on screen current (pages of 10).
//
// useShopOrders, in order:
//   1. The page arrives with the page the server read (`initial`, for the
//      URL's ?page=), shown at once; it counts as fresh for 10 s.
//   2. `page` comes from the URL. When it changes (a page link, Back,
//      Forward), the view becomes { page, asOf }: anchorFor pins pages 2+
//      so new orders don't shift them (order-pages.ts). Each view is its
//      own query; the previous page stays on screen, dimmed, until the
//      next one arrives (placeholderData), and the page after the current
//      one is fetched ahead, so "Next" is usually instant.
//   3. The hook joins the shop's private Realtime topic. Each successful
//      join (a rejoin too) and each "changed" ping refetches the page on
//      screen (other cached pages are marked stale and refetch when shown);
//      pings in a burst share one refetch a second (PING_SPACING_MS).
//      On page 1 a new order appears on top; on a pinned page the rows stay
//      and `newer` counts what arrived since.
//   4. While not connected it refetches every 30 s, and when the owner
//      comes back to the tab or the network returns.
//   5. While a move is saving (use-move-delivery.ts, optimistic), no
//      refetch starts: it would read the row before the move commits and
//      flip it back on screen. Requests made meanwhile are held, and one
//      refetch runs once every move has settled.
//   6. If a read is refused because nobody is signed in any more
//      (SessionEnded, orders-api.ts), `signedOut` is set: the board hides
//      the orders and offers "Sign in again"; nothing is retried or polled.
// What can go wrong: a refetch fails → the orders on screen stay, and
// `updateFailed` lets the board say so with a "Check now" button. A page
// that never loaded fails → `failed`, with "Try again".
import {
  keepPreviousData,
  useIsMutating,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { anchorFor, pageCount } from "./order-pages";
import { type BoardPage, type PageRequest, SessionEnded } from "./orders-api";
import {
  type InitialBoard,
  type ShopOrdersDeps,
  moveKey,
  pageKey,
  realShopOrdersDeps,
  shopOrdersKey,
} from "./shop-orders-deps";

export const FALLBACK_INTERVAL_MS = 30_000;
/** At most one refresh from Realtime pings in this long. */
export const PING_SPACING_MS = 1_000;
const FRESH_FOR_MS = 10_000;

export type Connection = "connecting" | "live" | "offline";

type Options = {
  shopId: string;
  /** The shop's Realtime topic ('shop:<id>', from the server). */
  topic: string;
  /** The page in the URL. */
  page: number;
  initial: InitialBoard;
  deps?: ShopOrdersDeps;
};

export function useShopOrders({
  shopId,
  topic,
  page,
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

  // Step 2: the view follows the URL's page. Set while rendering (React's
  // "adjust state when a prop changes"), so the new page's query starts in
  // this same render, with the page 1 it's leaving still in the cache.
  const [view, setView] = useState<PageRequest>(initial.view);
  const viewFor = useCallback(
    (to: number, from: PageRequest): PageRequest => {
      const shown = queryClient.getQueryData<BoardPage>(pageKey(shopId, from));
      const newestOnPage = shown?.orders[0]?.placedAt ?? null;
      return {
        page: to,
        asOf: anchorFor(to, { ...from, newestOnPage }, initial.openedAt),
      };
    },
    [queryClient, shopId, initial.openedAt],
  );
  // The server's read seeds the first view only. Once the board has left
  // it, that read is minutes old: if the cache has since dropped the entry
  // (5 minutes unused), coming back must read the page again, not rebuild
  // it from the first read as if it were fresh.
  const [leftFirstView, setLeftFirstView] = useState(false);
  if (page !== view.page) {
    setView(viewFor(page, view));
    if (!leftFirstView) setLeftFirstView(true);
  }

  const isInitial =
    !leftFirstView &&
    view.page === initial.view.page &&
    view.asOf === initial.view.asOf;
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
    placeholderData: keepPreviousData,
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
  // Step 6: nobody is signed in any more. The board puts the orders away.
  const signedOut = query.error instanceof SessionEnded;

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

  // Fetch the next page ahead (step 2), once this one is the real thing
  // (not the previous page held on screen) and nothing is saving.
  const data = query.isPlaceholderData ? undefined : query.data;
  const total = data?.total;
  const newestShown = data?.orders[0]?.placedAt;
  useEffect(() => {
    if (total === undefined || movesSaving) return;
    if (view.page >= pageCount(total)) return;
    const next = viewFor(view.page + 1, view);
    void queryClient.prefetchQuery({
      queryKey: pageKey(shopId, next),
      queryFn: ({ signal }) => fetchPage(shopId, next, signal),
      staleTime: FRESH_FOR_MS,
    });
    // newestShown: on page 1 a new order on top changes page 2's pin.
  }, [
    total,
    newestShown,
    movesSaving,
    view,
    viewFor,
    queryClient,
    shopId,
    fetchPage,
  ]);

  const shown = query.data;
  return {
    view,
    orders: shown?.orders ?? [],
    /** Orders up to the pin: "of N", and how many pages there are. */
    total: shown?.total ?? 0,
    /** Orders placed since a later page was pinned. */
    newer: shown?.newer ?? 0,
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

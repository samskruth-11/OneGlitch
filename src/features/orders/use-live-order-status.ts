"use client";

// Keeping an open order page's status current (Step 30; DECISIONS
// 2026-12-11, live order status).
//
// In order:
//   1. The page arrives with the status the server read (`initial`), shown
//      at once with no fetch (it counts as fresh for 10 s).
//   2. The hook joins the order's Realtime topic. Each successful join,
//      including a rejoin after a dropped connection, fetches the status
//      once: anything that changed between the server's read and the join
//      (or while disconnected) would otherwise be missed.
//   3. Each "changed" signal fetches the status again from our server
//      (GET /api/orders/<token>). The signal carries no data.
//   4. While not connected, it asks every 30 s instead. It also asks when
//      the shopper comes back to the tab or the network comes back (phones
//      drop the connection when the screen locks), if the last answer is
//      older than 10 s.
// What can go wrong: a fetch fails → the last status stays on screen and
// `updateFailed` lets the page say so, with a "Check now" button. Two
// fetches overlap → TanStack Query keeps them in order (one query per
// order), so an older answer never replaces a newer one.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { type SubscribeToOrder, subscribeToOrder } from "./order-channel";
import { type OrderStatus, orderStatusSchema } from "./order-status";

export const FALLBACK_INTERVAL_MS = 30_000;
const FRESH_FOR_MS = 10_000;

/** The status from our server's route; throws on anything but a good answer. */
export async function fetchOrderStatus(token: string): Promise<OrderStatus> {
  const response = await fetch(`/api/orders/${token}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`order status: HTTP ${response.status}`);
  return orderStatusSchema.parse(await response.json());
}

type Deps = {
  fetchStatus: (token: string) => Promise<OrderStatus>;
  subscribe: SubscribeToOrder;
};

const realDeps: Deps = {
  fetchStatus: fetchOrderStatus,
  subscribe: subscribeToOrder,
};

export type Connection = "connecting" | "live" | "offline";

type Options = {
  token: string;
  /** The order's Realtime topic, worked out on the server (order-topic.ts). */
  topic: string;
  initial: OrderStatus;
  deps?: Deps;
};

export function useLiveOrderStatus({
  token,
  topic,
  initial,
  deps = realDeps,
}: Options) {
  const { fetchStatus, subscribe } = deps;
  const queryClient = useQueryClient();
  // "connecting" until the first answer from Realtime. The server's render
  // and the browser's first one are both "connecting", so they match.
  const [connection, setConnection] = useState<Connection>("connecting");

  const query = useQuery({
    queryKey: ["order-status", token],
    queryFn: () => fetchStatus(token),
    initialData: initial,
    staleTime: FRESH_FOR_MS,
    refetchInterval: connection === "live" ? false : FALLBACK_INTERVAL_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  useEffect(() => {
    const fetchAgain = () =>
      void queryClient.invalidateQueries({ queryKey: ["order-status", token] });
    return subscribe(topic, {
      onChanged: fetchAgain,
      onConnection: (connected) => {
        setConnection(connected ? "live" : "offline");
        if (connected) fetchAgain();
      },
    });
  }, [queryClient, subscribe, token, topic]);

  return {
    status: query.data,
    /**
     * live: changes show within a second or two. offline: not connected,
     * asking every 30 s. connecting: neither yet (also the server's render).
     */
    connection,
    /** The last try to update failed; the status shown is the one before. */
    updateFailed: query.isRefetchError,
    checking: query.isFetching,
    /** When the status shown was read (milliseconds since 1970). */
    checkedAt: query.dataUpdatedAt,
    refresh: () => void query.refetch(),
  };
}

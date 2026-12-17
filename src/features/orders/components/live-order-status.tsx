"use client";

// LiveOrderStatus: the order page's live part. It gives the page its own
// TanStack Query cache (QueryProvider), keeps the status current with
// useLiveOrderStatus (Realtime signal → refetch; see that file for the
// steps) and draws it with OrderStatusView. The page passes the status it
// read on the server, so the first paint needs no fetch.
import { QueryProvider } from "@/lib/query/query-provider";
import type { OrderStatus } from "../order-status";
import { useLiveOrderStatus } from "../use-live-order-status";
import { OrderStatusView } from "./order-status-view";

type LiveOrderStatusProps = {
  token: string;
  /** The order's Realtime topic, worked out on the server. */
  topic: string;
  initial: OrderStatus;
  shopHref: string;
};

export function LiveOrderStatus(props: LiveOrderStatusProps) {
  return (
    <QueryProvider>
      <LiveView {...props} />
    </QueryProvider>
  );
}

function LiveView({ token, topic, initial, shopHref }: LiveOrderStatusProps) {
  const live = useLiveOrderStatus({ token, topic, initial });
  return (
    <OrderStatusView
      status={live.status}
      shopHref={shopHref}
      connection={live.connection}
      updateFailed={live.updateFailed}
      checking={live.checking}
      checkedAt={live.checkedAt}
      onCheckNow={live.refresh}
    />
  );
}

// Optimistic moves (Step 40): shown at once, rolled back on a refusal or a
// failure, and never undone or doubled by a refetch. A fake server holds
// the "real" statuses; each test decides when its answers arrive.
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AdminOrder, MoveRefusal } from "./admin-order";
import type { BoardCursor } from "./board-cursor";
import type { PaidPage } from "./board-read";
import type { ShopChannelHandlers } from "./shop-channel";

vi.mock("./shop-channel", () => ({ subscribeToShop: vi.fn() }));
vi.mock("@/lib/supabase/browser", () => ({ createClient: vi.fn() }));
const { useShopOrders } = await import("./use-shop-orders");
const { MoveRefused, useMoveDelivery } = await import("./use-move-delivery");
const { shopOrdersKey } = await import("./shop-orders-deps");

const shopId = "11111111-1111-4111-8111-111111111111";
type MoveResult = { ok: true } | { ok: false; reason: MoveRefusal };

function order(id: string, status: AdminOrder["status"]): AdminOrder {
  return {
    id,
    placedAt: "2026-12-12T05:30:00+00:00",
    paidAt: "2026-12-12T05:31:00+00:00",
    customer: { name: "Asha Rao", phone: "9876543210" },
    address: "12, 2nd Cross, Vidyanagar, Hubballi",
    status,
    statusChangedAt: "2026-12-12T05:31:00+00:00",
    refund: null,
    totalPaise: 4000,
    lines: [{ name: { en: "Milk bread" }, quantity: 1 }],
  };
}

/**
 * Lets TanStack Query hand its pending changes to React (it batches them on
 * a timer), before checking that something has NOT changed.
 */
const renders = () => act(() => new Promise((r) => setTimeout(r, 30)));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The database's statuses, and a page read from them. */
function fakeServer(orders: AdminOrder[]) {
  const rows = new Map(orders.map((o) => [o.id, o]));
  return {
    set: (id: string, status: AdminOrder["status"]) =>
      rows.set(id, { ...rows.get(id)!, status }),
    page: (): PaidPage => ({
      orders: [...rows.values()],
      waiting: [],
      total: rows.size,
      refunded: 0,
      first: 1,
      hasNewer: false,
      hasOlder: false,
      atTop: false,
    }),
  };
}

function setup(
  server: ReturnType<typeof fakeServer>,
  move: (id: string, from: string, to: string) => Promise<MoveResult>,
  fetchPage = vi.fn(async () => server.page()),
) {
  const channel = { handlers: null as ShopChannelHandlers | null };
  const deps = {
    fetchPage,
    move: vi.fn(move),
    subscribe: (_topic: string, handlers: ShopChannelHandlers) => {
      channel.handlers = handlers;
      return () => {};
    },
    isOnline: () => true,
    hasSession: async () => true,
    watchSession: () => () => {},
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, rerender } = renderHook(
    ({ cursor }: { cursor: BoardCursor | null }) => {
      const board = useShopOrders({
        shopId,
        topic: `shop:${shopId}`,
        cursor,
        initial: {
          cursor: null,
          data: server.page(),
          // Just now, so the first read counts as fresh (no fetch on mount).
          openedAt: new Date().toISOString(),
        },
        deps,
      });
      const mover = useMoveDelivery(shopId, board.refreshBoard, deps);
      return { board, mover };
    },
    { wrapper, initialProps: { cursor: null as BoardCursor | null } },
  );
  /** The owner changes page (the URL's cursor). */
  const showPage = (cursor: BoardCursor | null) => rerender({ cursor });
  const status = (id: string) =>
    result.current.board.orders.find((o) => o.id === id)!.status;
  /** Starts a move; the promise settles to the error, or undefined. */
  const startMove = (orderId: string, from: string, to: string) => {
    let settled!: Promise<unknown>;
    act(() => {
      settled = result.current.mover
        .mutateAsync({
          orderId,
          from: from as AdminOrder["status"],
          to: to as AdminOrder["status"],
        })
        .then(
          () => undefined,
          (error: unknown) => error,
        );
    });
    return settled;
  };
  return { channel, deps, status, startMove, showPage, client };
}

describe("an optimistic move", () => {
  it("shows at once, before the database answers, then refetches once", async () => {
    const server = fakeServer([order("a", "placed")]);
    const answer = deferred<MoveResult>();
    const { deps, status, startMove } = setup(server, () => answer.promise);

    const settled = startMove("a", "placed", "confirmed");
    await waitFor(() => expect(status("a")).toBe("confirmed"));
    expect(deps.move).toHaveBeenCalledWith("a", "placed", "confirmed");
    expect(deps.fetchPage).not.toHaveBeenCalled();

    server.set("a", "confirmed");
    answer.resolve({ ok: true });
    await act(async () => expect(await settled).toBeUndefined());
    await waitFor(() => expect(deps.fetchPage).toHaveBeenCalledTimes(1));
    expect(status("a")).toBe("confirmed");
  });

  // Found in review: a "new orders" count (a number) was once cached under
  // the shop's prefix, and the move wrote into it as if it were a page:
  // applyMove threw, and the move was never sent. A move writes pages only.
  it("moves with something other than a page cached under the shop", async () => {
    const server = fakeServer([order("a", "placed")]);
    const answer = deferred<MoveResult>();
    const { deps, status, startMove, client } = setup(
      server,
      () => answer.promise,
    );
    const countKey = [...shopOrdersKey(shopId), "newer"];
    client.setQueryData(countKey, 3);

    const settled = startMove("a", "placed", "confirmed");
    await waitFor(() => expect(status("a")).toBe("confirmed"));
    expect(deps.move).toHaveBeenCalledWith("a", "placed", "confirmed");
    // The count is untouched.
    expect(client.getQueryData(countKey)).toBe(3);

    server.set("a", "confirmed");
    answer.resolve({ ok: true });
    await act(async () => expect(await settled).toBeUndefined());
  });

  // Found in review: a page change during a save started a read, which
  // could fetch the row before the move committed and flip it back.
  it("holds a page change's read while a move is saving, then reads", async () => {
    const server = fakeServer([order("a", "placed")]);
    const answer = deferred<MoveResult>();
    const { deps, status, startMove, showPage } = setup(
      server,
      () => answer.promise,
    );

    const settled = startMove("a", "placed", "confirmed");
    await waitFor(() => expect(status("a")).toBe("confirmed"));
    // Next, then straight back to page 1, while the move is still saving.
    showPage({
      dir: "before",
      paidAt: "2026-12-12T05:31:00+00:00",
      id: "00000000-0000-4000-8000-000000000001",
    });
    showPage(null);
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(deps.fetchPage).not.toHaveBeenCalled();
    expect(status("a")).toBe("confirmed");

    server.set("a", "confirmed");
    answer.resolve({ ok: true });
    await act(async () => expect(await settled).toBeUndefined());
    await waitFor(() => expect(deps.fetchPage).toHaveBeenCalled());
    expect(status("a")).toBe("confirmed");
  });

  it.each(["not-allowed", "not-paid", "stale"] as const)(
    "is taken back when refused (%s), with the reason",
    async (reason) => {
      const server = fakeServer([order("a", "placed")]);
      const answer = deferred<MoveResult>();
      // The refetch after the refusal is held, to see the rollback alone.
      const refetch = deferred<PaidPage>();
      const { deps, status, startMove } = setup(
        server,
        () => answer.promise,
        vi.fn(() => refetch.promise),
      );

      const settled = startMove("a", "placed", "confirmed");
      await waitFor(() => expect(status("a")).toBe("confirmed"));
      answer.resolve({ ok: false, reason });
      const error = await act(() => settled);

      expect(error).toBeInstanceOf(MoveRefused);
      expect((error as InstanceType<typeof MoveRefused>).reason).toBe(reason);
      await waitFor(() => expect(status("a")).toBe("placed"));
      // …and the board asks the database for the truth.
      await waitFor(() => expect(deps.fetchPage).toHaveBeenCalledTimes(1));
    },
  );

  it("is taken back when the request fails (network)", async () => {
    const server = fakeServer([order("a", "placed")]);
    const answer = deferred<MoveResult>();
    // Held, as above: the rollback, not a refetch, must bring "placed".
    const refetch = deferred<PaidPage>();
    const { status, startMove } = setup(
      server,
      () => answer.promise,
      vi.fn(() => refetch.promise),
    );

    const settled = startMove("a", "placed", "confirmed");
    await waitFor(() => expect(status("a")).toBe("confirmed"));
    answer.reject(new TypeError("Failed to fetch"));
    const error = await act(() => settled);

    expect(error).not.toBeInstanceOf(MoveRefused);
    await waitFor(() => expect(status("a")).toBe("placed"));
  });

  // A move is never sent late (decided 15 Dec 2026):
  // TanStack Query's default pauses a mutation started offline and sends it
  // when the network returns, minutes or hours later, a cancel included.
  it("is never kept to send later: offline, it's tried at once and fails", async () => {
    const server = fakeServer([order("a", "placed")]);
    const refetch = deferred<PaidPage>();
    const { deps, status, startMove } = setup(
      server,
      async () => {
        throw new TypeError("Failed to fetch");
      },
      vi.fn(() => refetch.promise),
    );
    onlineManager.setOnline(false);
    try {
      const error = await act(() => startMove("a", "placed", "cancelled"));

      expect(error).toBeInstanceOf(TypeError);
      expect(deps.move).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(status("a")).toBe("placed"));
      // Back online: nothing was waiting, so nothing is sent.
      act(() => onlineManager.setOnline(true));
      await renders();
      expect(deps.move).toHaveBeenCalledTimes(1);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("isn't undone by a refetch that started before the tap", async () => {
    const server = fakeServer([order("a", "placed")]);
    const answer = deferred<MoveResult>();
    const early = deferred<PaidPage>();
    const fetchPage = vi.fn(() => early.promise);
    const { channel, status, startMove } = setup(
      server,
      () => answer.promise,
      fetchPage,
    );

    // A Realtime ping starts a refetch, which reads "placed"…
    act(() => channel.handlers!.onChanged());
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(1));
    // …the owner taps before it answers…
    void startMove("a", "placed", "confirmed");
    await waitFor(() => expect(status("a")).toBe("confirmed"));
    // …and its old answer arrives late: cancelled, so it's dropped.
    await act(async () => early.resolve(server.page()));
    await renders();
    expect(status("a")).toBe("confirmed");
  });

  it("holds Realtime pings until it has saved, then refetches once", async () => {
    const server = fakeServer([order("a", "placed")]);
    const answer = deferred<MoveResult>();
    const { channel, deps, status, startMove } = setup(
      server,
      () => answer.promise,
    );

    const settled = startMove("a", "placed", "confirmed");
    await waitFor(() => expect(status("a")).toBe("confirmed"));
    // The trigger pings as the update commits (twice, say): held.
    act(() => {
      channel.handlers!.onChanged();
      channel.handlers!.onChanged();
    });
    await renders();
    expect(deps.fetchPage).not.toHaveBeenCalled();
    expect(status("a")).toBe("confirmed");

    server.set("a", "confirmed");
    answer.resolve({ ok: true });
    await act(() => settled);
    await waitFor(() => expect(deps.fetchPage).toHaveBeenCalledTimes(1));
    await renders();
    expect(deps.fetchPage).toHaveBeenCalledTimes(1);
    // Applied once: the refetch confirms it, nothing is stepped twice.
    expect(status("a")).toBe("confirmed");
  });

  it("rolls back only its own order while another move is saving", async () => {
    const server = fakeServer([order("a", "placed"), order("b", "confirmed")]);
    const slow = deferred<MoveResult>();
    const refusal = deferred<MoveResult>();
    const { deps, status, startMove } = setup(server, (id) =>
      id === "a" ? slow.promise : refusal.promise,
    );

    void startMove("a", "placed", "confirmed");
    const refused = startMove("b", "confirmed", "packed");
    await waitFor(() => {
      expect(status("a")).toBe("confirmed");
      expect(status("b")).toBe("packed");
    });
    refusal.resolve({ ok: false, reason: "not-allowed" });
    await act(() => refused);

    await waitFor(() => expect(status("b")).toBe("confirmed"));
    expect(status("a")).toBe("confirmed");
    // No refetch yet: a's move is still saving.
    await renders();
    expect(deps.fetchPage).not.toHaveBeenCalled();
  });
});

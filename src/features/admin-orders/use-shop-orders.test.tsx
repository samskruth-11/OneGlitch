import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminOrder } from "./admin-order";
import type { BoardPage, PageRequest } from "./orders-api";
import type { ShopChannelHandlers } from "./shop-channel";
import type { InitialBoard } from "./shop-orders-deps";

// The real channel and client need Supabase's address and key: fakes only.
vi.mock("./shop-channel", () => ({ subscribeToShop: vi.fn() }));
vi.mock("@/lib/supabase/browser", () => ({ createClient: vi.fn() }));
const { shopOrdersKey } = await import("./shop-orders-deps");
const { FALLBACK_INTERVAL_MS, PING_SPACING_MS, useShopOrders } =
  await import("./use-shop-orders");

const shopId = "11111111-1111-4111-8111-111111111111";
const topic = `shop:${shopId}`;
// Just now: the server's read counts as fresh for 10 s from this moment.
const openedAt = new Date().toISOString();
const newestOnPage1 = "2026-12-14T05:30:00+00:00";

function order(
  id: string,
  status: AdminOrder["status"] = "placed",
  placedAt = newestOnPage1,
): AdminOrder {
  return {
    id,
    placedAt,
    paidAt: placedAt,
    customer: { name: "Asha Rao", phone: "9876543210" },
    address: "12, 2nd Cross, Vidyanagar, Hubballi",
    status,
    statusChangedAt: placedAt,
    totalPaise: 4000,
    lines: [{ name: { en: "Milk bread" }, quantity: 1 }],
  };
}

/** Page n holds one order named "p<n>"; 35 orders, so 4 pages. */
const pageData = (page: number, extra: Partial<BoardPage> = {}): BoardPage => ({
  orders: [order(`p${page}`)],
  total: 35,
  newer: 0,
  ...extra,
});

const onPage1: InitialBoard = {
  view: { page: 1, asOf: null },
  data: pageData(1),
  openedAt,
};

type FetchPage = (
  shop: string,
  view: PageRequest,
  signal?: AbortSignal,
) => Promise<BoardPage>;

function setup(
  fetchPage: ReturnType<typeof vi.fn<FetchPage>> = vi.fn<FetchPage>(
    async (_shop, view) => pageData(view.page),
  ),
  initial = onPage1,
) {
  const channel = {
    handlers: null as ShopChannelHandlers | null,
    unsubscribed: false,
  };
  const subscribe = vi.fn((t: string, handlers: ShopChannelHandlers) => {
    expect(t).toBe(topic);
    channel.handlers = handlers;
    return () => {
      channel.unsubscribed = true;
    };
  });
  const deps = { fetchPage, move: vi.fn(), subscribe, isOnline: () => true };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const board = renderHook(
    ({ page }) => useShopOrders({ shopId, topic, page, initial, deps }),
    { wrapper, initialProps: { page: initial.view.page } },
  );
  /** The views asked for, in order ("page@asOf"). */
  const asked = () =>
    fetchPage.mock.calls.map(([, v]) => `${v.page}@${v.asOf ?? "live"}`);
  return { channel, board, fetchPage, asked, client };
}

afterEach(() => vi.useRealTimers());

describe("useShopOrders", () => {
  it("shows the server's page at once, without fetching it", () => {
    const { board, asked } = setup();
    expect(board.result.current.orders.map((o) => o.id)).toEqual(["p1"]);
    expect(board.result.current.total).toBe(35);
    expect(board.result.current.connection).toBe("connecting");
    // Only the page after it, fetched ahead.
    expect(asked()).not.toContain("1@live");
  });

  it("fetches the next page ahead, pinned at page 1's newest order", async () => {
    const { asked } = setup();
    await waitFor(() => expect(asked()).toContain(`2@${newestOnPage1}`));
  });

  it("refetches the page on screen on joining and on each ping", async () => {
    const fetchPage = vi.fn<FetchPage>(async (_shop, view) =>
      view.page === 1
        ? { ...pageData(1), orders: [order("p1", "confirmed")] }
        : pageData(view.page),
    );
    const { board, channel, asked } = setup(fetchPage);

    act(() => channel.handlers!.onConnection(true));
    await waitFor(() =>
      expect(board.result.current.orders[0]!.status).toBe("confirmed"),
    );
    expect(board.result.current.connection).toBe("live");
    const before = asked().filter((v) => v === "1@live").length;

    act(() => channel.handlers!.onChanged());
    await waitFor(() =>
      expect(asked().filter((v) => v === "1@live").length).toBe(before + 1),
    );
  });

  // The same server answer can be mounted again minutes later
  // (Back from another page). It must not pass for fresh.
  it("reads the page again at once when the server's read is old", async () => {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    const { asked } = setup(undefined, {
      ...onPage1,
      openedAt: fiveMinutesAgo,
    });
    await waitFor(() => expect(asked()).toContain("1@live"));
  });

  // A busy shop pings several times a second.
  it("spaces pings out: a burst is one refetch now and one a second later", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { channel, asked } = setup();
    const page1Reads = () => asked().filter((v) => v === "1@live").length;

    act(() => {
      for (let i = 0; i < 5; i += 1) channel.handlers!.onChanged();
    });
    await waitFor(() => expect(page1Reads()).toBe(1));
    await act(() => vi.advanceTimersByTimeAsync(PING_SPACING_MS - 200));
    expect(page1Reads()).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(400));
    await waitFor(() => expect(page1Reads()).toBe(2));
    // Nothing more is waiting.
    await act(() => vi.advanceTimersByTimeAsync(PING_SPACING_MS * 3));
    expect(page1Reads()).toBe(2);
  });

  // Found in a code review: a read slower than the spacing was restarted
  // by every later ping, so on a slow connection none ever landed.
  it("lets a slow read land: later pings wait for it, then ask once more", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const answers: ((page: BoardPage) => void)[] = [];
    const signals: AbortSignal[] = [];
    const fetchPage = vi.fn<FetchPage>((_shop, view, signal) => {
      if (view.page !== 1) return new Promise(() => {});
      if (signal) signals.push(signal);
      return new Promise((resolve) => answers.push(resolve));
    });
    const { board, channel } = setup(fetchPage);

    // A ping starts a read; three more arrive over the next 2.5 s.
    act(() => channel.handlers!.onChanged());
    await waitFor(() => expect(answers).toHaveLength(1));
    for (let i = 0; i < 3; i += 1) {
      await act(() => vi.advanceTimersByTimeAsync(PING_SPACING_MS - 150));
      act(() => channel.handlers!.onChanged());
    }
    // The read is still the first one, and it wasn't aborted.
    expect(answers).toHaveLength(1);
    expect(signals[0]!.aborted).toBe(false);

    // It lands, and the pings that came meanwhile get one read of their own.
    await act(async () =>
      answers[0]!({ ...pageData(1), orders: [order("p1", "confirmed")] }),
    );
    await waitFor(() =>
      expect(board.result.current.orders[0]!.status).toBe("confirmed"),
    );
    await act(() => vi.advanceTimersByTimeAsync(PING_SPACING_MS));
    await waitFor(() => expect(answers).toHaveLength(2));
  });

  it("hands each read a signal, aborted when the read is dropped", async () => {
    const signals: AbortSignal[] = [];
    const fetchPage = vi.fn<FetchPage>((_shop, view, signal) => {
      if (view.page === 1 && signal) signals.push(signal);
      return new Promise(() => {}); // never answers
    });
    const { channel, client } = setup(fetchPage);

    act(() => channel.handlers!.onChanged());
    await waitFor(() => expect(signals).toHaveLength(1));
    expect(signals[0]!.aborted).toBe(false);
    await act(() => client.cancelQueries({ queryKey: shopOrdersKey(shopId) }));
    expect(signals[0]!.aborted).toBe(true);
  });

  it("changes page from the URL, keeping the old page on screen meanwhile", async () => {
    let deliver: () => void = () => {};
    const fetchPage = vi.fn<FetchPage>((_shop, view) =>
      view.page === 3
        ? new Promise((resolve) => {
            deliver = () => resolve(pageData(3));
          })
        : Promise.resolve(pageData(view.page)),
    );
    const { board, asked } = setup(fetchPage);

    board.rerender({ page: 3 });
    // Pinned at the newest order page 1 showed, as page 2 would be.
    await waitFor(() => expect(asked()).toContain(`3@${newestOnPage1}`));
    expect(board.result.current.view.page).toBe(3);
    expect(board.result.current.changingPage).toBe(true);
    expect(board.result.current.orders.map((o) => o.id)).toEqual(["p1"]);

    await act(async () => deliver());
    await waitFor(() =>
      expect(board.result.current.orders.map((o) => o.id)).toEqual(["p3"]),
    );
    expect(board.result.current.changingPage).toBe(false);
  });

  it("keeps the pin between later pages; page 1 is live again", async () => {
    const onPage3: InitialBoard = {
      view: { page: 3, asOf: openedAt },
      data: pageData(3),
      openedAt,
    };
    const { board, asked } = setup(undefined, onPage3);

    board.rerender({ page: 2 });
    await waitFor(() => expect(asked()).toContain(`2@${openedAt}`));
    board.rerender({ page: 1 });
    await waitFor(() => expect(asked()).toContain("1@live"));
    expect(board.result.current.view).toEqual({ page: 1, asOf: null });
  });

  it("never shows the server's first read again once the cache let it go", async () => {
    const fetchPage = vi.fn<FetchPage>(async (_shop, view) =>
      view.page === 1
        ? { ...pageData(1), orders: [order("p1", "packed")] }
        : pageData(view.page),
    );
    const { board, asked, client } = setup(fetchPage);

    board.rerender({ page: 2 });
    await waitFor(() =>
      expect(board.result.current.orders.map((o) => o.id)).toEqual(["p2"]),
    );
    // Page 1's cache entry is collected (5 minutes unused, by default).
    client.removeQueries({ queryKey: [...shopOrdersKey(shopId), 1, null] });
    const before = asked().filter((v) => v === "1@live").length;

    board.rerender({ page: 1 });
    // The page is read again, not rebuilt from the minutes-old first read.
    await waitFor(() =>
      expect(asked().filter((v) => v === "1@live").length).toBe(before + 1),
    );
    await waitFor(() =>
      expect(board.result.current.orders[0]!.status).toBe("packed"),
    );
  });

  it("counts new orders on a pinned page instead of moving its rows", () => {
    const onPage2: InitialBoard = {
      view: { page: 2, asOf: openedAt },
      data: pageData(2, { newer: 2 }),
      openedAt,
    };
    const { board } = setup(undefined, onPage2);
    expect(board.result.current.newer).toBe(2);
    expect(board.result.current.orders.map((o) => o.id)).toEqual(["p2"]);
  });

  it("asks every 30 s while the connection is down", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { channel, board, asked } = setup();

    act(() => channel.handlers!.onConnection(false));
    expect(board.result.current.connection).toBe("offline");
    const before = asked().filter((v) => v === "1@live").length;
    await act(() => vi.advanceTimersByTimeAsync(FALLBACK_INTERVAL_MS + 100));
    expect(asked().filter((v) => v === "1@live").length).toBeGreaterThan(
      before,
    );
  });

  it("keeps the orders on screen when a refetch fails", async () => {
    const fetchPage = vi.fn<FetchPage>(async () => {
      throw new Error("orders read failed (500)");
    });
    const { board, channel } = setup(fetchPage);

    act(() => channel.handlers!.onChanged());
    // After the one quiet retry (about a second).
    await waitFor(() => expect(board.result.current.updateFailed).toBe(true), {
      timeout: 3000,
    });
    expect(board.result.current.failed).toBe(false);
    expect(board.result.current.orders.map((o) => o.id)).toEqual(["p1"]);
  });

  it("says a page failed when it never loaded, and tries again", async () => {
    let fail = true;
    const fetchPage = vi.fn<FetchPage>(async (_shop, view) => {
      if (view.page === 4 && fail) throw new Error("orders read failed (500)");
      return pageData(view.page);
    });
    const { board } = setup(fetchPage);

    board.rerender({ page: 4 });
    await waitFor(() => expect(board.result.current.failed).toBe(true), {
      timeout: 3000,
    });
    fail = false;
    act(() => board.result.current.refresh());
    await waitFor(() =>
      expect(board.result.current.orders.map((o) => o.id)).toEqual(["p4"]),
    );
    expect(board.result.current.failed).toBe(false);
  });

  it("leaves the channel when the board goes away", () => {
    const { board, channel } = setup();
    board.unmount();
    expect(channel.unsubscribed).toBe(true);
  });
});

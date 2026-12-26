import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminOrder } from "./admin-order";
import { type BoardCursor, cursorKey, olderCursor } from "./board-cursor";
import type { PaidPage } from "./board-read";
import { manyOrders, servePaidPage } from "./components/order-fixtures";
import type { ShopChannelHandlers } from "./shop-channel";
import type { InitialBoard } from "./shop-orders-deps";

// The real channel and client need Supabase's address and key: fakes only.
vi.mock("./shop-channel", () => ({ subscribeToShop: vi.fn() }));
vi.mock("@/lib/supabase/browser", () => ({ createClient: vi.fn() }));
const { pageKey, shopOrdersKey } = await import("./shop-orders-deps");
const { FALLBACK_INTERVAL_MS, PING_SPACING_MS, useShopOrders } =
  await import("./use-shop-orders");

const shopId = "11111111-1111-4111-8111-111111111111";
const topic = `shop:${shopId}`;
// Just now: the server's read counts as fresh for 10 s from this moment.
const openedAt = new Date().toISOString();

// 35 paid orders, newest paid first: pages start at 0, 10, 20 and 30.
const all = manyOrders(35);
const page2 = olderCursor(all.slice(0, 10))!;
const page3 = olderCursor(all.slice(10, 20))!;
const firstId = (page: number) => all[(page - 1) * 10]!.id;

/** The orders, with the first one's status changed (a move seen later). */
const withFirst = (status: AdminOrder["status"]) =>
  all.map((o, i) => (i === 0 ? { ...o, status } : o));

const onPage1: InitialBoard = {
  cursor: null,
  data: servePaidPage(all, null),
  openedAt,
};

type FetchPage = (
  shop: string,
  cursor: BoardCursor | null,
  signal?: AbortSignal,
) => Promise<PaidPage>;

function setup(
  fetchPage: ReturnType<typeof vi.fn<FetchPage>> = vi.fn<FetchPage>(
    async (_shop, cursor) => servePaidPage(all, cursor),
  ),
  initial = onPage1,
  signedIn: boolean | null = true,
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
  // The session as the browser's cookies hold it, and the "check now"
  // the hook registers (session-hint.ts in the app).
  const session = {
    has: signedIn,
    check: null as (() => void) | null,
  };
  const deps = {
    fetchPage,
    move: vi.fn(),
    subscribe,
    isOnline: () => true,
    hasSession: async () => session.has,
    watchSession: (check: () => void) => {
      session.check = check;
      return () => {
        session.check = null;
      };
    },
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const board = renderHook(
    ({ cursor }) => useShopOrders({ shopId, topic, cursor, initial, deps }),
    {
      wrapper,
      initialProps: { cursor: initial.cursor as BoardCursor | null },
    },
  );
  /** The pages asked for, in order, by their keys ("newest" is page 1). */
  const asked = () => fetchPage.mock.calls.map(([, c]) => cursorKey(c));
  const reads = (cursor: BoardCursor | null) =>
    asked().filter((k) => k === cursorKey(cursor)).length;
  return {
    channel,
    board,
    fetchPage,
    asked,
    reads,
    client,
    session,
  };
}

const shownIds = (board: { result: { current: { orders: AdminOrder[] } } }) =>
  board.result.current.orders.map((o) => o.id);

afterEach(() => vi.useRealTimers());

describe("useShopOrders", () => {
  it("shows the server's page at once, without fetching it", () => {
    const { board, reads } = setup();
    expect(shownIds(board)[0]).toBe(firstId(1));
    expect(board.result.current.total).toBe(35);
    expect(board.result.current.first).toBe(1);
    expect(board.result.current.connection).toBe("connecting");
    expect(reads(null)).toBe(0);
  });

  it("fetches Next ahead: the orders paid before page 1's last one", async () => {
    const { reads } = setup();
    await waitFor(() => expect(reads(page2)).toBe(1));
  });

  it("offers Previous and Next, and Previous from page 2 is page 1", async () => {
    const { board } = setup();
    expect(board.result.current.newerPage).toBeNull();
    expect(board.result.current.olderPage).toEqual({ to: page2 });

    board.rerender({ cursor: page2 });
    await waitFor(() => expect(board.result.current.first).toBe(11));
    expect(board.result.current.newerPage).toEqual({ to: null });
    expect(board.result.current.olderPage).toEqual({ to: page3 });
  });

  it("refetches the page on screen on joining and on each ping", async () => {
    const fetchPage = vi.fn<FetchPage>(async (_shop, cursor) =>
      servePaidPage(withFirst("confirmed"), cursor),
    );
    const { board, channel, reads } = setup(fetchPage);

    act(() => channel.handlers!.onConnection(true));
    await waitFor(() =>
      expect(board.result.current.orders[0]!.status).toBe("confirmed"),
    );
    expect(board.result.current.connection).toBe("live");
    const before = reads(null);

    act(() => channel.handlers!.onChanged());
    await waitFor(() => expect(reads(null)).toBe(before + 1));
  });

  // The same server answer can be mounted again minutes later
  // (Back from another page). It must not pass for fresh.
  it("reads the page again at once when the server's read is old", async () => {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    const { reads } = setup(undefined, {
      ...onPage1,
      openedAt: fiveMinutesAgo,
    });
    await waitFor(() => expect(reads(null)).toBe(1));
  });

  // A busy shop pings several times a second.
  it("spaces pings out: a burst is one refetch now and one a second later", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { channel, reads } = setup();

    act(() => {
      for (let i = 0; i < 5; i += 1) channel.handlers!.onChanged();
    });
    await waitFor(() => expect(reads(null)).toBe(1));
    await act(() => vi.advanceTimersByTimeAsync(PING_SPACING_MS - 200));
    expect(reads(null)).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(400));
    await waitFor(() => expect(reads(null)).toBe(2));
    // Nothing more is waiting.
    await act(() => vi.advanceTimersByTimeAsync(PING_SPACING_MS * 3));
    expect(reads(null)).toBe(2);
  });

  // Found in a code review: a read slower than the spacing was restarted
  // by every later ping, so on a slow connection none ever landed.
  it("lets a slow read land: later pings wait for it, then ask once more", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const answers: ((page: PaidPage) => void)[] = [];
    const signals: AbortSignal[] = [];
    const fetchPage = vi.fn<FetchPage>((_shop, cursor, signal) => {
      if (cursor) return new Promise(() => {});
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
      answers[0]!(servePaidPage(withFirst("confirmed"), null)),
    );
    await waitFor(() =>
      expect(board.result.current.orders[0]!.status).toBe("confirmed"),
    );
    await act(() => vi.advanceTimersByTimeAsync(PING_SPACING_MS));
    await waitFor(() => expect(answers).toHaveLength(2));
  });

  it("hands each read a signal, aborted when the read is dropped", async () => {
    const signals: AbortSignal[] = [];
    const fetchPage = vi.fn<FetchPage>((_shop, cursor, signal) => {
      if (!cursor && signal) signals.push(signal);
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
    const fetchPage = vi.fn<FetchPage>((_shop, cursor) =>
      cursorKey(cursor) === cursorKey(page3)
        ? new Promise((resolve) => {
            deliver = () => resolve(servePaidPage(all, page3));
          })
        : Promise.resolve(servePaidPage(all, cursor)),
    );
    const { board, reads } = setup(fetchPage);

    board.rerender({ cursor: page3 });
    await waitFor(() => expect(reads(page3)).toBe(1));
    expect(board.result.current.view).toEqual(page3);
    expect(board.result.current.changingPage).toBe(true);
    expect(shownIds(board)[0]).toBe(firstId(1));

    await act(async () => deliver());
    await waitFor(() => expect(shownIds(board)[0]).toBe(firstId(3)));
    expect(board.result.current.changingPage).toBe(false);
    expect(board.result.current.first).toBe(21);
  });

  it("page 1 is live again when the URL goes back to it", async () => {
    const onPage3: InitialBoard = {
      cursor: page3,
      data: servePaidPage(all, page3),
      openedAt,
    };
    const { board, reads } = setup(undefined, onPage3);

    board.rerender({ cursor: null });
    await waitFor(() => expect(reads(null)).toBe(1));
    expect(board.result.current.view).toBeNull();
    expect(board.result.current.newer).toBe(0);
  });

  it("never shows the server's first read again once the cache let it go", async () => {
    const fetchPage = vi.fn<FetchPage>(async (_shop, cursor) =>
      servePaidPage(withFirst("packed"), cursor),
    );
    const { board, reads, client } = setup(fetchPage);

    board.rerender({ cursor: page2 });
    await waitFor(() => expect(shownIds(board)[0]).toBe(firstId(2)));
    // Page 1's cache entry is collected (5 minutes unused, by default).
    client.removeQueries({ queryKey: pageKey(shopId, null) });
    const before = reads(null);

    board.rerender({ cursor: null });
    // The page is read again, not rebuilt from the minutes-old first read.
    await waitFor(() => expect(reads(null)).toBe(before + 1));
    await waitFor(() =>
      expect(board.result.current.orders[0]!.status).toBe("packed"),
    );
  });

  it("counts unrefunded arrivals since page 1, without moving the rows", async () => {
    let current = all;
    const fetchPage = vi.fn<FetchPage>(async (_shop, cursor) =>
      servePaidPage(current, cursor),
    );
    const { board, client } = setup(fetchPage);

    board.rerender({ cursor: page2 });
    await waitFor(() => expect(shownIds(board)[0]).toBe(firstId(2)));
    expect(board.result.current.newer).toBe(0);

    // Two new orders; a capture recorded late with an older paid time (it
    // arrived: counted); a replaced checkout's late payment, refunded at
    // once (not counted).
    const [late] = manyOrders(1, 0.5);
    current = [
      ...manyOrders(2, -2),
      { ...manyOrders(1, -3)[0]!, status: "cancelled", refund: "replaced" },
      late!,
      ...all,
    ];
    await act(() =>
      client.invalidateQueries({ queryKey: shopOrdersKey(shopId) }),
    );
    await waitFor(() => expect(board.result.current.newer).toBe(3));
    // The same rows; only their place in the list moved along.
    expect(shownIds(board)[0]).toBe(firstId(2));
  });

  it("counts from the server's read when a later page is opened directly", async () => {
    const onPage2: InitialBoard = {
      cursor: page2,
      data: servePaidPage(all, page2),
      openedAt: new Date(Date.now() - 60_000).toISOString(),
    };
    const fetchPage = vi.fn<FetchPage>(async (_shop, cursor) =>
      servePaidPage([...manyOrders(1, -1), ...all], cursor),
    );
    const { board } = setup(fetchPage, onPage2);
    await waitFor(() => expect(board.result.current.newer).toBe(1));
  });

  it("counts nothing on page 1", async () => {
    const fetchPage = vi.fn<FetchPage>(async (_shop, cursor) =>
      servePaidPage([...manyOrders(2, -2), ...all], cursor),
    );
    const { board, channel, reads } = setup(fetchPage);
    act(() => channel.handlers!.onChanged());
    await waitFor(() => expect(reads(null)).toBe(1));
    await waitFor(() => expect(board.result.current.total).toBe(37));
    expect(board.result.current.newer).toBe(0);
  });

  it("lists a new order page 1 doesn't show: a payment recorded late", async () => {
    let current = all;
    const fetchPage = vi.fn<FetchPage>(async (_shop, cursor) =>
      servePaidPage(current, cursor),
    );
    const { board, client } = setup(fetchPage);
    // The usual day: every new order is among the page's rows.
    expect(board.result.current.waiting).toEqual({ orders: [], more: false });

    // Paid hours ago, so it sorts on page 3; recorded just now, still New.
    const late: AdminOrder = { ...all[25]!, status: "placed" };
    current = all.map((o) => (o.id === late.id ? late : o));
    await act(() =>
      client.invalidateQueries({ queryKey: shopOrdersKey(shopId) }),
    );
    await waitFor(() =>
      expect(board.result.current.waiting.orders.map((o) => o.id)).toEqual([
        late.id,
      ]),
    );
    expect(shownIds(board)).not.toContain(late.id);

    // A later page is for older orders: it doesn't list it.
    board.rerender({ cursor: page2 });
    await waitFor(() => expect(shownIds(board)[0]).toBe(firstId(2)));
    expect(board.result.current.waiting.orders).toEqual([]);
  });

  it("says when a Previous page has reached the newest orders", () => {
    const top: BoardCursor = {
      dir: "after",
      paidAt: all[4]!.paidAt!,
      id: all[4]!.id,
    };
    const { board } = setup(undefined, {
      cursor: top,
      data: servePaidPage(all, top),
      openedAt,
    });
    expect(board.result.current.atTop).toBe(true);
  });

  it("asks every 30 s while the connection is down", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { channel, board, reads } = setup();

    act(() => channel.handlers!.onConnection(false));
    expect(board.result.current.connection).toBe("offline");
    const before = reads(null);
    await act(() => vi.advanceTimersByTimeAsync(FALLBACK_INTERVAL_MS + 100));
    expect(reads(null)).toBeGreaterThan(before);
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
    expect(shownIds(board)[0]).toBe(firstId(1));
  });

  it("says a page failed when it never loaded, and tries again", async () => {
    let fail = true;
    const fetchPage = vi.fn<FetchPage>(async (_shop, cursor) => {
      if (cursorKey(cursor) === cursorKey(page3) && fail)
        throw new Error("orders read failed (500)");
      return servePaidPage(all, cursor);
    });
    const { board } = setup(fetchPage);

    board.rerender({ cursor: page3 });
    await waitFor(() => expect(board.result.current.failed).toBe(true), {
      timeout: 3000,
    });
    fail = false;
    act(() => board.result.current.refresh());
    await waitFor(() => expect(shownIds(board)[0]).toBe(firstId(3)));
    expect(board.result.current.failed).toBe(false);
  });

  it("leaves the channel when the board goes away", () => {
    const { board, channel } = setup();
    board.unmount();
    expect(channel.unsubscribed).toBe(true);
  });
});

// Signing out happens in one tab; the board in another kept showing
// customers' names, phones and addresses until its next read, which an
// idle tab never made.
describe("useShopOrders, when the session ends in another tab", () => {
  it("puts the orders away and drops them from the cache", async () => {
    const { board, session, client } = setup();
    session.has = false;
    act(() => session.check!());

    await waitFor(() => expect(board.result.current.signedOut).toBe(true));
    expect(board.result.current.orders).toEqual([]);
    const cached = client
      .getQueryCache()
      .findAll({ queryKey: shopOrdersKey(shopId) });
    expect(cached.every((query) => query.state.data === undefined)).toBe(true);
  });

  it("stops reading: a ping afterwards asks the database nothing", async () => {
    const { board, session, channel, fetchPage } = setup();
    session.has = false;
    act(() => session.check!());
    await waitFor(() => expect(board.result.current.signedOut).toBe(true));
    const before = fetchPage.mock.calls.length;

    act(() => channel.handlers!.onChanged());
    await new Promise((done) => setTimeout(done, PING_SPACING_MS + 100));
    expect(fetchPage.mock.calls.length).toBe(before);
    expect(board.result.current.orders).toEqual([]);
  });

  // The hint can come from anything that posts on the channel, or from a
  // tab that opened the sign-in page while still signed in: only the
  // session itself decides.
  it.each([
    ["still signed in", true],
    ["it can't tell", null],
  ])("keeps the orders when %s", async (_, has) => {
    const { board, session } = setup();
    session.has = has;
    act(() => session.check!());
    await act(() => Promise.resolve());

    expect(board.result.current.signedOut).toBe(false);
    expect(shownIds(board)[0]).toBe(firstId(1));
  });

  // Next.js keeps a page you leave and shows it again on Back, its
  // effects run again: signed out in this tab meanwhile, the board must
  // not come back with the orders.
  it("checks each time it's shown, and puts the orders away if signed out", async () => {
    const { board } = setup(undefined, undefined, false);
    await waitFor(() => expect(board.result.current.signedOut).toBe(true));
    expect(board.result.current.orders).toEqual([]);
  });

  it("stops watching when the board closes", () => {
    const { board, session } = setup();
    expect(session.check).not.toBeNull();
    board.unmount();
    expect(session.check).toBeNull();
  });
});

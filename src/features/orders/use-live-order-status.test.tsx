import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrderChannelHandlers } from "./order-channel";
import type { OrderStatus } from "./order-status";

// The real channel needs Supabase's address and key; every test passes a fake.
vi.mock("./order-channel", () => ({ subscribeToOrder: vi.fn() }));
const { FALLBACK_INTERVAL_MS, useLiveOrderStatus } =
  await import("./use-live-order-status");

const token = "0123456789abcdef0123456789abcdef";
const topic = "order:fake-topic";
const initial: OrderStatus = {
  orderId: "6dc4f3a6-a583-4a20-aad5-dd05c0c19383",
  shop: { slug: "kesari-oven", name: "Kesari Oven" },
  placedAt: "2026-12-11T14:57:27.685985+00:00",
  totalPaise: 13000,
  payment: "paid",
  delivery: "placed",
  updatedAt: "2026-12-11T14:57:27.685985+00:00",
  lines: [{ name: { en: "Toor dal" }, quantity: 1 }],
};
const packed: OrderStatus = { ...initial, delivery: "packed" };

/** A fake channel: the test plays Supabase, calling the handlers itself. */
function fakeChannel() {
  const channel = {
    handlers: null as OrderChannelHandlers | null,
    unsubscribed: false,
    subscribe: vi.fn((t: string, handlers: OrderChannelHandlers) => {
      expect(t).toBe(topic);
      channel.handlers = handlers;
      return () => {
        channel.unsubscribed = true;
      };
    }),
  };
  return channel;
}

function setup(fetchStatus: (token: string) => Promise<OrderStatus>) {
  const channel = fakeChannel();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () =>
      useLiveOrderStatus({
        token,
        topic,
        initial,
        deps: { fetchStatus, subscribe: channel.subscribe },
      }),
    { wrapper },
  );
  return { channel, hook };
}

afterEach(() => vi.useRealTimers());

describe("useLiveOrderStatus", () => {
  it("shows the server's status at once, without fetching, still connecting", () => {
    const fetchStatus = vi.fn();
    const { hook } = setup(fetchStatus);
    expect(hook.result.current.status).toEqual(initial);
    expect(hook.result.current.connection).toBe("connecting");
    expect(fetchStatus).not.toHaveBeenCalled();
  });

  it("catches up when the channel connects, then shows it's live", async () => {
    const fetchStatus = vi.fn().mockResolvedValue(packed);
    const { hook, channel } = setup(fetchStatus);
    act(() => channel.handlers?.onConnection(true));
    await waitFor(() => expect(hook.result.current.status).toEqual(packed));
    expect(fetchStatus).toHaveBeenCalledWith(token);
    expect(hook.result.current.connection).toBe("live");
  });

  it("says it's offline when the channel can't connect or drops", () => {
    const { hook, channel } = setup(vi.fn());
    act(() => channel.handlers?.onConnection(false));
    expect(hook.result.current.connection).toBe("offline");
  });

  it("fetches the new status when the signal arrives", async () => {
    const fetchStatus = vi.fn().mockResolvedValue(initial);
    const { hook, channel } = setup(fetchStatus);
    act(() => channel.handlers?.onConnection(true));
    await waitFor(() => expect(fetchStatus).toHaveBeenCalledTimes(1));

    fetchStatus.mockResolvedValue(packed);
    act(() => channel.handlers?.onChanged());
    await waitFor(() => expect(hook.result.current.status).toEqual(packed));
  });

  it("keeps the last status and says so when a fetch fails", async () => {
    const fetchStatus = vi.fn().mockRejectedValue(new Error("offline"));
    const { hook, channel } = setup(fetchStatus);
    act(() => channel.handlers?.onChanged());
    await waitFor(() => expect(hook.result.current.updateFailed).toBe(true));
    expect(hook.result.current.status).toEqual(initial);
  });

  it("asks every 30 s while it isn't connected, and stops once it is", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchStatus = vi.fn().mockResolvedValue(initial);
    const { channel } = setup(fetchStatus);

    await act(() => vi.advanceTimersByTimeAsync(FALLBACK_INTERVAL_MS + 100));
    expect(fetchStatus).toHaveBeenCalledTimes(1);

    act(() => channel.handlers?.onConnection(true));
    await waitFor(() => expect(fetchStatus).toHaveBeenCalledTimes(2));
    await act(() => vi.advanceTimersByTimeAsync(FALLBACK_INTERVAL_MS * 3));
    expect(fetchStatus).toHaveBeenCalledTimes(2);

    act(() => channel.handlers?.onConnection(false));
    await act(() => vi.advanceTimersByTimeAsync(FALLBACK_INTERVAL_MS + 100));
    expect(fetchStatus).toHaveBeenCalledTimes(3);
  });

  it("lets the shopper check now", async () => {
    const fetchStatus = vi.fn().mockResolvedValue(packed);
    const { hook } = setup(fetchStatus);
    act(() => hook.result.current.refresh());
    await waitFor(() => expect(hook.result.current.status).toEqual(packed));
  });

  it("stops listening when the page goes away", () => {
    const { hook, channel } = setup(vi.fn());
    hook.unmount();
    expect(channel.unsubscribed).toBe(true);
  });
});

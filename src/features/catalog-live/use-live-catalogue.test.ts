import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogueChannelHandlers } from "./catalogue-channel";

// The real channel needs Supabase's address and key: a fake channel only.
vi.mock("@/lib/supabase/browser", () => ({ createClient: vi.fn() }));
const { REFRESH_DELAY_MS, REFRESH_JITTER_MS, useLiveCatalogue } =
  await import("./use-live-catalogue");

const topic = "catalogue:kesari-oven";

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

function setup({ random = (): number => 0 } = {}) {
  const channel = {
    handlers: null as CatalogueChannelHandlers | null,
    topics: [] as string[],
    unsubscribed: [] as string[],
  };
  const subscribe = vi.fn((t: string, handlers: CatalogueChannelHandlers) => {
    channel.topics.push(t);
    channel.handlers = handlers;
    return () => {
      channel.unsubscribed.push(t);
    };
  });
  const refresh = vi.fn();
  const hook = renderHook(
    (props: { topic: string; refresh: () => void }) =>
      useLiveCatalogue({ ...props, subscribe, random }),
    { initialProps: { topic, refresh } },
  );
  const signal = () => act(() => channel.handlers!.onChanged());
  const connect = (ok: boolean) =>
    act(() => channel.handlers!.onConnection(ok));
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  return { channel, subscribe, refresh, hook, signal, connect, wait };
}

beforeEach(() => {
  vi.useFakeTimers();
  setHidden(false);
});
afterEach(() => vi.useRealTimers());

describe("useLiveCatalogue", () => {
  it("joins the shop's topic and refreshes once things are quiet after a signal", () => {
    const { channel, refresh, signal, wait } = setup();
    expect(channel.topics).toEqual([topic]);

    signal();
    wait(REFRESH_DELAY_MS - 1);
    expect(refresh).not.toHaveBeenCalled();
    wait(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes once for several signals in a row", () => {
    const { refresh, signal, wait } = setup();
    signal();
    wait(REFRESH_DELAY_MS / 2);
    signal();
    wait(REFRESH_DELAY_MS / 2);
    signal();
    wait(REFRESH_DELAY_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("doesn't refresh on the first join, only on a rejoin", () => {
    const { refresh, connect, wait } = setup();
    connect(true);
    wait(REFRESH_DELAY_MS * 2);
    expect(refresh).not.toHaveBeenCalled();

    // The connection drops (offline, a channel error), then comes back.
    connect(false);
    wait(REFRESH_DELAY_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
    connect(true);
    wait(REFRESH_DELAY_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a refused or failed join changes nothing on the page", () => {
    const { refresh, connect, wait } = setup();
    connect(false);
    connect(false);
    wait(REFRESH_DELAY_MS * 5);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("holds a signal while the tab is hidden, and refreshes on return", () => {
    const { refresh, signal, wait } = setup();
    act(() => setHidden(true));
    signal();
    signal();
    wait(REFRESH_DELAY_MS * 5);
    expect(refresh).not.toHaveBeenCalled();

    act(() => setHidden(false));
    wait(REFRESH_DELAY_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("doesn't refresh on return when nothing changed meanwhile", () => {
    const { refresh, wait } = setup();
    act(() => setHidden(true));
    act(() => setHidden(false));
    wait(REFRESH_DELAY_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("leaves the channel and drops a waiting refresh when the page goes away", () => {
    const { channel, refresh, hook, signal, wait } = setup();
    signal();
    hook.unmount();
    wait(REFRESH_DELAY_MS * 2);
    expect(channel.unsubscribed).toEqual([topic]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("moves to the new shop's topic, and keeps the channel when only refresh changes", () => {
    const { channel, subscribe, hook, signal, wait } = setup();
    const newer = vi.fn();
    hook.rerender({ topic, refresh: newer });
    expect(subscribe).toHaveBeenCalledTimes(1);
    signal();
    wait(REFRESH_DELAY_MS);
    expect(newer).toHaveBeenCalledTimes(1);

    hook.rerender({ topic: "catalogue:tulasi-kirana", refresh: newer });
    expect(channel.unsubscribed).toEqual([topic]);
    expect(channel.topics).toEqual([topic, "catalogue:tulasi-kirana"]);
  });

  it("adds a random part to the wait, so open pages don't all refresh at once", () => {
    // random() = 0.5 → 1000 + 750 ms.
    const { refresh, signal, wait } = setup({ random: () => 0.5 });
    signal();
    wait(REFRESH_DELAY_MS + REFRESH_JITTER_MS / 2 - 1);
    expect(refresh).not.toHaveBeenCalled();
    wait(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a tab hidden during the wait refreshes only when shown again", () => {
    const { refresh, signal, wait } = setup();
    signal();
    act(() => setHidden(true));
    wait(REFRESH_DELAY_MS * 5);
    expect(refresh).not.toHaveBeenCalled();

    act(() => setHidden(false));
    wait(REFRESH_DELAY_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("catches up when a join works after the first one failed", () => {
    const { refresh, connect, wait } = setup();
    connect(false);
    connect(true);
    wait(REFRESH_DELAY_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

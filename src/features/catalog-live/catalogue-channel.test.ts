import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A fake Supabase browser client: records what the channel code asks of it.
type Status = "SUBSCRIBED" | "CHANNEL_ERROR" | "TIMED_OUT" | "CLOSED";
const fake = vi.hoisted(() => ({
  setAuth: vi.fn(async () => {}),
  channels: [] as { topic: string }[],
  removed: [] as unknown[],
  created: [] as {
    topic: string;
    config: unknown;
    onBroadcast?: () => void;
    event?: string;
    onStatus?: (status: Status) => void;
  }[],
}));

vi.mock("@/lib/supabase/browser", () => ({
  createClient: () => ({
    realtime: { setAuth: fake.setAuth },
    getChannels: () => fake.channels,
    removeChannel: vi.fn(async (c: unknown) => {
      fake.removed.push(c);
    }),
    channel: (topic: string, opts: { config: unknown }) => {
      const record: (typeof fake.created)[number] = {
        topic,
        config: opts.config,
      };
      fake.created.push(record);
      const channel = {
        on: (_type: string, filter: { event: string }, cb: () => void) => {
          record.event = filter.event;
          record.onBroadcast = cb;
          return channel;
        },
        subscribe: (cb: (status: Status) => void) => {
          record.onStatus = cb;
          return channel;
        },
      };
      return channel;
    },
  }),
}));

const { subscribeToCatalogue } = await import("./catalogue-channel");

const topic = "catalogue:kesari-oven";
// The Supabase client is fetched on demand, so wait for that import too.
const flush = async () => {
  await vi.dynamicImportSettled();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

beforeEach(() => {
  // The browser is idle at once (pageSettled has its own tests).
  vi.stubGlobal("requestIdleCallback", (callback: () => void) => {
    callback();
    return 1;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fake.setAuth.mockReset();
  fake.setAuth.mockImplementation(async () => {});
  fake.channels = [];
  fake.removed = [];
  fake.created = [];
});

describe("subscribeToCatalogue", () => {
  it("joins a private channel and reports signals and the connection", async () => {
    const onChanged = vi.fn();
    const onConnection = vi.fn();
    subscribeToCatalogue(topic, { onChanged, onConnection });
    await flush();

    const [joined] = fake.created;
    expect(fake.setAuth).toHaveBeenCalled();
    expect(joined).toMatchObject({
      topic,
      config: { private: true },
      event: "changed",
    });

    joined!.onStatus!("SUBSCRIBED");
    joined!.onBroadcast!();
    joined!.onStatus!("CHANNEL_ERROR");
    joined!.onStatus!("TIMED_OUT");
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(onConnection.mock.calls).toEqual([[true], [false], [false]]);
  });

  it("reports not connected when the join itself fails", async () => {
    fake.setAuth.mockRejectedValue(new Error("network"));
    const onConnection = vi.fn();
    subscribeToCatalogue(topic, { onChanged: vi.fn(), onConnection });
    await flush();
    expect(onConnection).toHaveBeenCalledWith(false);
    expect(fake.created).toHaveLength(0);
  });

  it("joins only after the page has loaded", async () => {
    const state = vi
      .spyOn(document, "readyState", "get")
      .mockReturnValue("interactive");
    subscribeToCatalogue(topic, { onChanged: vi.fn(), onConnection: vi.fn() });
    await flush();
    expect(fake.created).toHaveLength(0);

    state.mockReturnValue("complete");
    window.dispatchEvent(new Event("load"));
    await flush();
    expect(fake.created).toHaveLength(1);
  });

  it("offline, reports not connected and joins once the network is back", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const onConnection = vi.fn();
    subscribeToCatalogue(topic, { onChanged: vi.fn(), onConnection });
    await flush();
    expect(onConnection.mock.calls).toEqual([[false]]);
    expect(fake.created).toHaveLength(0);

    window.dispatchEvent(new Event("online"));
    await flush();
    expect(fake.created).toHaveLength(1);
  });

  it("leaves a lingering channel of the same topic before joining", async () => {
    const old = { topic: `realtime:${topic}` };
    fake.channels = [old, { topic: "realtime:catalogue:other" }];
    subscribeToCatalogue(topic, { onChanged: vi.fn(), onConnection: vi.fn() });
    await flush();
    expect(fake.removed).toEqual([old]);
    expect(fake.created).toHaveLength(1);
  });

  it("leaves on unsubscribe, and doesn't join if that came first", async () => {
    const stop = subscribeToCatalogue(topic, {
      onChanged: vi.fn(),
      onConnection: vi.fn(),
    });
    stop();
    await flush();
    expect(fake.created).toHaveLength(0);

    const stop2 = subscribeToCatalogue(topic, {
      onChanged: vi.fn(),
      onConnection: vi.fn(),
    });
    await flush();
    stop2();
    expect(fake.removed).toHaveLength(1);
  });
});

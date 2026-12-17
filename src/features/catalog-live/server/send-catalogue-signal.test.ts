import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// A fake admin client: records the channels and what was sent on them.
const fake = vi.hoisted(() => ({
  sends: [] as { topic: string; config: unknown; event: string }[],
  removed: [] as string[],
  httpSend: vi.fn(async () => ({ success: true }) as const),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    channel: (topic: string, opts: { config: unknown }) => ({
      topic,
      httpSend: async (event: string, payload: unknown, o: unknown) => {
        fake.sends.push({ topic, config: opts.config, event });
        expect(payload).toEqual({});
        expect(o).toEqual({ timeout: 5000 });
        return fake.httpSend();
      },
    }),
    removeChannel: async (channel: { topic: string }) => {
      fake.removed.push(channel.topic);
    },
  }),
}));

const {
  EXPIRY_GRACE_MS,
  realtimeSender,
  sendCatalogueSignal,
  signalAfterExpiry,
} = await import("./send-catalogue-signal");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fake.sends = [];
  fake.removed = [];
  fake.httpSend.mockReset();
  fake.httpSend.mockImplementation(async () => ({ success: true }) as const);
});

describe("realtimeSender", () => {
  it("sends an empty 'changed' on the private topic, then lets the channel go", async () => {
    await realtimeSender()("catalogue:kesari-oven");
    expect(fake.sends).toEqual([
      {
        topic: "catalogue:kesari-oven",
        config: { private: true },
        event: "changed",
      },
    ]);
    expect(fake.removed).toEqual(["catalogue:kesari-oven"]);
  });

  it("lets the channel go when the send fails, and rejects", async () => {
    fake.httpSend.mockRejectedValue(new Error("Request timed out"));
    await expect(realtimeSender()("catalogue:kesari-oven")).rejects.toThrow(
      "Request timed out",
    );
    expect(fake.removed).toEqual(["catalogue:kesari-oven"]);
  });
});

describe("sendCatalogueSignal", () => {
  it("signals every shop's topic", async () => {
    const send = vi.fn(async () => {});
    const result = await sendCatalogueSignal(
      ["kesari-oven", "tulasi-kirana"],
      () => send,
    );
    expect(send.mock.calls).toEqual([
      ["catalogue:kesari-oven"],
      ["catalogue:tulasi-kirana"],
    ]);
    expect(result).toEqual({
      sent: ["kesari-oven", "tulasi-kirana"],
      failed: [],
    });
  });

  it("a failed send loses only that shop's signal, logged by slug", async () => {
    const send = vi.fn(async (topic: string) => {
      if (topic === "catalogue:kesari-oven") throw new Error("503");
    });
    const result = await sendCatalogueSignal(
      ["kesari-oven", "tulasi-kirana"],
      () => send,
    );
    expect(result).toEqual({
      sent: ["tulasi-kirana"],
      failed: ["kesari-oven"],
    });
    expect(console.error).toHaveBeenCalledWith(
      "Catalogue signal not sent for kesari-oven: 503",
    );
  });

  it("never throws: not configured, or a slug that can't be a topic", async () => {
    const unconfigured = await sendCatalogueSignal(["kesari-oven"], () => {
      throw new Error("Missing SUPABASE_SECRET_KEY");
    });
    expect(unconfigured).toEqual({ sent: [], failed: ["kesari-oven"] });

    const send = vi.fn(async () => {});
    const bad = await sendCatalogueSignal(
      ["Not A Slug", "kesari-oven"],
      () => send,
    );
    expect(bad).toEqual({ sent: ["kesari-oven"], failed: ["Not A Slug"] });
  });
});

describe("signalAfterExpiry", () => {
  it("waits the grace period for the expiry to land, then signals", async () => {
    const steps: string[] = [];
    await signalAfterExpiry(["kesari-oven"], {
      wait: async (ms) => void steps.push(`wait ${ms}`),
      send: async (shops) => {
        steps.push(`send ${shops.join(",")}`);
        return { sent: [...shops], failed: [] };
      },
    });
    expect(steps).toEqual([`wait ${EXPIRY_GRACE_MS}`, "send kesari-oven"]);
    expect(EXPIRY_GRACE_MS).toBeGreaterThanOrEqual(1000);
  });
});

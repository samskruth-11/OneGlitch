import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("serverEnv", () => {
  it("can be imported without the secret (next build loads routes)", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    await expect(import("./server")).resolves.toBeDefined();
    vi.unstubAllEnvs();
  });

  it("refuses a missing key, naming the variable", async () => {
    const { serverEnv } = await import("./server");
    expect(() => serverEnv({})).toThrow(/SUPABASE_SECRET_KEY is missing/);
  });

  it("refuses a key that isn't the secret key, without printing it", async () => {
    const { serverEnv } = await import("./server");
    const wrong = "sb_publishable_not-a-secret";
    expect(() => serverEnv({ SUPABASE_SECRET_KEY: wrong })).toThrow(
      /must be the secret key/,
    );
    try {
      serverEnv({ SUPABASE_SECRET_KEY: wrong });
    } catch (error) {
      expect((error as Error).message).not.toContain(wrong);
    }
  });

  it("returns a good key", async () => {
    const { serverEnv } = await import("./server");
    expect(serverEnv({ SUPABASE_SECRET_KEY: "sb_secret_fake0123" })).toEqual({
      SUPABASE_SECRET_KEY: "sb_secret_fake0123",
    });
  });
});

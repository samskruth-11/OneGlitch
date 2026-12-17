import { describe, expect, it } from "vitest";

// The browser's order: this file runs before Zod is loaded, so Zod must pick
// up the setting it left on globalThis. Nothing imports Zod above this
// line, and each test file gets fresh modules.
describe("instrumentation-client", () => {
  it("switches Zod's eval-compiled parsers off for schemas made after it", async () => {
    await import("./instrumentation-client");
    const { config } = await import("zod/v4/core");
    expect(config().jitless).toBe(true);
  });

  it("leaves object parsing working", async () => {
    const { z } = await import("zod");
    const schema = z.object({ qty: z.number().int().positive() });
    expect(schema.parse({ qty: 2 })).toEqual({ qty: 2 });
    expect(schema.safeParse({ qty: 0 }).success).toBe(false);
  });
});

// moveDelivery against a fake Supabase client that records each query's
// calls and answers like PostgREST would. The page read's tests are in
// board-read.test.ts.
import { describe, expect, it, vi } from "vitest";
import { fakeClient } from "@/lib/supabase/fake-client";
import { moveDelivery } from "./orders-api";

describe("moveDelivery", () => {
  // A stalled move used to freeze the board on "Saving…".
  it("has a time limit; a move that got no answer counts as failed", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client, queries } = fakeClient({
      // What supabase-js answers when its request is aborted.
      rows: () => ({ error: { code: "", message: "AbortError" } }),
      head: () => ({ count: 0 }),
    });

    const result = await moveDelivery(client, "o1", "placed", "confirmed");

    expect(result).toEqual({ ok: false, reason: "failed" });
    const limit = queries[0]!.calls.find(([m]) => m === "abortSignal");
    expect(limit?.[1][0]).toBeInstanceOf(AbortSignal);
    logged.mockRestore();
  });
});

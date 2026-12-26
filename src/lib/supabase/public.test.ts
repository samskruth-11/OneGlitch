import { afterEach, expect, it, vi } from "vitest";
import { createPublicClient } from "./public";

vi.mock("@/lib/env/public", () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-for-tests",
  },
}));

afterEach(() => vi.unstubAllGlobals());

// Without this, `next build` keeps the answer for the next build (public.ts).
it("reads without leaving a copy in Next.js's fetch cache", async () => {
  const fetchSpy = vi.fn<typeof fetch>(
    async () =>
      new Response("[]", { headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetchSpy);

  await createPublicClient().from("shops").select("id");

  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(fetchSpy.mock.calls[0]![1]).toMatchObject({
    method: "GET",
    cache: "no-store",
  });
});

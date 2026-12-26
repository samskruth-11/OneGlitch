// listShops against a fake Supabase client: every shop, in slug batches,
// past the old cap of 50; the build prerenders only the first ones.
import { describe, expect, it, vi } from "vitest";
import { type Call, fakeClient, has } from "@/lib/supabase/fake-client";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
const client = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => client.current,
}));
const { PRERENDER_SHOPS, listShopSlugs, listShops } = await import("./shops");

const shops = Array.from({ length: 1203 }, (_, i) => ({
  slug: `shop-${String(i + 1).padStart(4, "0")}`,
  name: `Shop ${i + 1}`,
  city: "Hubballi",
}));

/** Served like PostgREST: by slug, after .gt("slug", …), .limit(n) at a time. */
function database() {
  const arg = (calls: Call[], method: string, index: number) =>
    calls.find(([m]) => m === method)?.[1][index];
  return fakeClient({
    rows: (calls) => {
      const after = arg(calls, "gt", 1) as string | undefined;
      const limit = arg(calls, "limit", 0) as number;
      return {
        data: shops.filter((s) => !after || s.slug > after).slice(0, limit),
      };
    },
    head: () => ({ count: 0 }),
  });
}

describe("listShops", () => {
  it("lists every shop, in slug batches, past the old cap of 50", async () => {
    const fake = database();
    client.current = fake.client;
    const listed = await listShops();

    expect(listed).toHaveLength(1203);
    expect(listed.at(-1)!.slug).toBe("shop-1203");
    // 500 + 500 + 203: the short batch ends it.
    expect(fake.queries).toHaveLength(3);
    for (const { calls } of fake.queries) {
      expect(has(calls, "order", "slug")).toBe(true);
    }
    expect(has(fake.queries[1]!.calls, "gt", "slug", "shop-0500")).toBe(true);
  });

  it("prerenders only the first PRERENDER_SHOPS", async () => {
    client.current = database().client;
    const slugs = await listShopSlugs();
    expect(slugs).toHaveLength(PRERENDER_SHOPS);
    expect(slugs[0]).toBe("shop-0001");
  });

  it("throws when a batch fails", async () => {
    client.current = fakeClient({
      rows: () => ({ error: { message: "connection reset" } }),
      head: () => ({ count: 0 }),
    }).client;
    await expect(listShops()).rejects.toThrow(
      "Couldn't list shops: connection reset",
    );
  });
});

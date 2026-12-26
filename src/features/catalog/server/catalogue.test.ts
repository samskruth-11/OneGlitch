// getCatalogue against a fake Supabase client: the shop and its categories,
// then every product in id batches, past the old cap of 500.
import { describe, expect, it, vi } from "vitest";
import { type Call, fakeClient, has } from "@/lib/supabase/fake-client";

// "server-only" throws outside a server bundle, and the cache calls need
// Next.js's request: both stubbed. The client is the fake below.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
const client = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => client.current,
}));
const { getCatalogue } = await import("./catalogue");

const shopId = "11111111-1111-4111-8111-111111111111";
const categoryId = "22222222-2222-4222-8222-222222222222";

/** `count` products, ids in order, half of them in the one category. */
function products(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    slug: `product-${i + 1}`,
    name: { en: `Product ${i + 1}` },
    description: {},
    price_paise: 1000,
    in_stock: true,
    image_path: null,
    category_id: i % 2 ? categoryId : null,
  }));
}

/** Argument `index` of the first `method` call, if any. */
const arg = (calls: Call[], method: string, index: number) =>
  calls.find(([m]) => m === method)?.[1][index];

/** A database with one shop of `all` products, served like PostgREST. */
function database(all: ReturnType<typeof products>, shop: unknown = {}) {
  return fakeClient({
    rows: (calls) => {
      if (has(calls, "from", "shops")) {
        return {
          data: shop && {
            id: shopId,
            categories: [
              {
                id: categoryId,
                slug: "breads",
                name: { en: "Breads" },
                sort: 1,
              },
            ],
          },
        };
      }
      // .gt("id", after) and .limit(n), as the read sends them.
      const after = arg(calls, "gt", 1) as string | undefined;
      const limit = arg(calls, "limit", 0) as number;
      return {
        data: all.filter((p) => !after || p.id > after).slice(0, limit),
      };
    },
    head: () => ({ count: 0 }),
  });
}

describe("getCatalogue", () => {
  it("reads every product, in id batches, past the old cap of 500", async () => {
    const fake = database(products(1203));
    client.current = fake.client;
    const catalogue = await getCatalogue("kesari-oven");

    expect(catalogue!.products).toHaveLength(1203);
    expect(catalogue!.categories).toEqual([
      { slug: "breads", name: { en: "Breads" }, sort: 1 },
    ]);
    // Products carry their category's slug, not its id.
    expect(
      catalogue!.products.filter((p) => p.categorySlug === "breads"),
    ).toHaveLength(601);
    const batches = fake.queries.filter((q) =>
      has(q.calls, "from", "products"),
    );
    // 500 + 500 + 203: the short batch ends it.
    expect(batches).toHaveLength(3);
    for (const { calls } of batches) {
      expect(has(calls, "eq", "shop_id", shopId)).toBe(true);
      expect(has(calls, "order", "id")).toBe(true);
    }
    expect(has(batches[1]!.calls, "gt", "id", products(500)[499]!.id)).toBe(
      true,
    );
  });

  it("is null for an unknown shop, without reading products", async () => {
    const fake = database(products(3), null);
    client.current = fake.client;
    expect(await getCatalogue("no-such-shop")).toBeNull();
    expect(fake.queries).toHaveLength(1);
  });

  it("throws when a batch fails, so nothing partial is cached", async () => {
    const fake = fakeClient({
      rows: (calls) =>
        has(calls, "from", "shops")
          ? { data: { id: shopId, categories: [] } }
          : { error: { message: "canceling statement due to timeout" } },
      head: () => ({ count: 0 }),
    });
    client.current = fake.client;
    await expect(getCatalogue("kesari-oven")).rejects.toThrow(
      `Couldn't load the catalogue of "kesari-oven": canceling statement`,
    );
  });
});

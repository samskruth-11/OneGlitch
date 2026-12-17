import { describe, expect, it, vi } from "vitest";

// "server-only" throws outside a server bundle; the logic under test is
// plain, so the guard is stubbed. The public Supabase client isn't used:
// every test passes its own lookup.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn() }));

const { checkStorefrontPath } = await import("./shop-check");

const shopOnly = (shop: string | undefined) => ({ shop, item: null });
const category = (slug: string) => ({
  shop: "kesari-oven",
  item: { kind: "category" as const, slug },
});
const product = (slug: string) => ({
  shop: "kesari-oven",
  item: { kind: "product" as const, slug },
});

describe("checkStorefrontPath", () => {
  it("finds a shop the lookup knows", async () => {
    const lookup = vi.fn().mockResolvedValue(true);
    await expect(
      checkStorefrontPath(shopOnly("kesari-oven"), lookup),
    ).resolves.toBe("found");
    expect(lookup).toHaveBeenCalledWith("kesari-oven", null);
  });

  it("asks about the category or product too on their pages", async () => {
    const lookup = vi.fn().mockResolvedValue(true);
    await expect(checkStorefrontPath(category("breads"), lookup)).resolves.toBe(
      "found",
    );
    expect(lookup).toHaveBeenLastCalledWith("kesari-oven", {
      kind: "category",
      slug: "breads",
    });
    await expect(checkStorefrontPath(product("rusk"), lookup)).resolves.toBe(
      "found",
    );
    expect(lookup).toHaveBeenLastCalledWith("kesari-oven", {
      kind: "product",
      slug: "rusk",
    });
  });

  it("reports what the lookup doesn't know as missing", async () => {
    const lookup = vi.fn().mockResolvedValue(false);
    for (const path of [
      shopOnly("no-such-shop"),
      category("nope"),
      product("nope"),
    ]) {
      await expect(checkStorefrontPath(path, lookup)).resolves.toBe("missing");
    }
  });

  it.each([
    shopOnly("Bad..Slug"),
    shopOnly("kesari%20oven"),
    shopOnly(""),
    shopOnly(undefined),
    category("Bad..Slug"),
    category(""),
    product("Bad..Slug"),
    product("UPPER"),
  ])(
    "reports a malformed slug (%j) as missing without asking the database",
    async (path) => {
      const lookup = vi.fn();
      await expect(checkStorefrontPath(path, lookup)).resolves.toBe("missing");
      expect(lookup).not.toHaveBeenCalled();
    },
  );

  it("answers unknown when the database can't be asked, never missing", async () => {
    const lookup = vi.fn().mockRejectedValue(new Error("network down"));
    await expect(checkStorefrontPath(product("rusk"), lookup)).resolves.toBe(
      "unknown",
    );
  });
});

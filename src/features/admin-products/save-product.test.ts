import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductInput } from "./product-schema";
import {
  CATEGORY_GONE,
  PHOTO_ELSEWHERE,
  type ProductStore,
  SLUG_TAKEN,
  type SaveContext,
  saveProduct,
} from "./save-product";

const SHOP = { id: "shop-kesari", slug: "kesari-oven" };
const PRODUCT_ID = "7c1e2d3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
const CATEGORY = "2b8c6f4e-3d1a-4c5b-9e7f-1a2b3c4d5e6f";

const typed: ProductInput = {
  name: "Ladi pav (6 pcs)",
  price: "45.50",
  categoryId: CATEGORY,
  inStock: true,
  slug: "ladi-pav-6",
  imagePath: "kesari-oven/0b1c2d3e-4f50-4617-8899-aabbccddeeff.webp",
};

const create: SaveContext = { shop: SHOP, target: { kind: "create" } };
const update: SaveContext = {
  shop: SHOP,
  target: {
    kind: "update",
    id: PRODUCT_ID,
    currentName: { en: "Ladi pav", kn: "ಲಾಡಿ ಪಾವ್" },
  },
};

function fakeStore(
  answer: { error: { code?: string } | null; updated?: number } = {
    error: null,
  },
) {
  return {
    insert: vi.fn(async () => ({ error: answer.error })),
    update: vi.fn(async () => ({
      error: answer.error,
      updated: answer.updated ?? 1,
    })),
  } satisfies ProductStore;
}

afterEach(() => vi.restoreAllMocks());

describe("saveProduct", () => {
  it("adds the product to the server's shop, price in paise", async () => {
    const store = fakeStore();
    const outcome = await saveProduct(typed, create, store);

    expect(outcome).toEqual({ ok: true, slug: "ladi-pav-6" });
    expect(store.insert).toHaveBeenCalledWith({
      shop_id: "shop-kesari",
      name: { en: "Ladi pav (6 pcs)" },
      price_paise: 4550,
      category_id: CATEGORY,
      in_stock: true,
      slug: "ladi-pav-6",
      image_path: typed.imagePath,
    });
  });

  it("ignores a shop id sent from the browser", async () => {
    const store = fakeStore();
    await saveProduct({ ...typed, shop_id: "shop-tulasi" }, create, store);
    expect(store.insert).toHaveBeenCalledWith(
      expect.objectContaining({ shop_id: "shop-kesari" }),
    );
  });

  it("edits the shop's product and keeps the other languages' names", async () => {
    const store = fakeStore();
    const outcome = await saveProduct(typed, update, store);

    expect(outcome.ok).toBe(true);
    expect(store.update).toHaveBeenCalledWith(
      PRODUCT_ID,
      "shop-kesari",
      expect.objectContaining({
        name: { en: "Ladi pav (6 pcs)", kn: "ಲಾಡಿ ಪಾವ್" },
      }),
    );
  });

  it("returns the schema's field messages and writes nothing", async () => {
    const store = fakeStore();
    const outcome = await saveProduct(
      { ...typed, name: " ", price: "free" },
      create,
      store,
    );

    expect(outcome).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: {
        name: "Enter the product's name.",
        price: "Enter a price like 45 or 45.50.",
      },
    });
    expect(store.insert).not.toHaveBeenCalled();
  });

  it("refuses a photo from another shop's folder before writing", async () => {
    const store = fakeStore();
    const outcome = await saveProduct(
      { ...typed, imagePath: "tulasi-kirana/toor-dal-1kg.avif" },
      create,
      store,
    );
    expect(outcome).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: { imagePath: PHOTO_ELSEWHERE },
    });
    expect(store.insert).not.toHaveBeenCalled();
  });

  it.each([
    ["23505", { slug: SLUG_TAKEN }],
    ["23503", { categoryId: CATEGORY_GONE }],
  ])("turns database error %s into a field message", async (code, fields) => {
    const outcome = await saveProduct(
      typed,
      create,
      fakeStore({ error: { code } }),
    );
    expect(outcome).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: fields,
    });
  });

  it("reports a refusal by the database's rules as forbidden", async () => {
    const outcome = await saveProduct(
      typed,
      create,
      fakeStore({ error: { code: "42501" } }),
    );
    expect(outcome).toEqual({ ok: false, reason: "forbidden" });
  });

  it("reports a product that no longer matches as not found", async () => {
    const outcome = await saveProduct(
      typed,
      update,
      fakeStore({ error: null, updated: 0 }),
    );
    expect(outcome).toEqual({ ok: false, reason: "not-found" });
  });

  it("logs only the code of an unexpected error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const outcome = await saveProduct(
      typed,
      create,
      fakeStore({ error: { code: "57014" } }),
    );
    expect(outcome).toEqual({ ok: false, reason: "unavailable" });
    expect(log).toHaveBeenCalledWith("save-product: failed (57014)");
  });

  it("treats a store that throws (network down) as unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = fakeStore();
    store.insert.mockRejectedValueOnce(new Error("fetch failed"));
    const outcome = await saveProduct(typed, create, store);
    expect(outcome).toEqual({ ok: false, reason: "unavailable" });
  });
});

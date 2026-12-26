import { describe, expect, it } from "vitest";
import type { Catalogue, CatalogueProduct } from "./catalogue";
import { buildCards, buildShelves } from "./shelves";

const product = (
  slug: string,
  categorySlug: string | null,
  extra: Partial<CatalogueProduct> = {},
): CatalogueProduct => ({
  id: `id-${slug}`,
  slug,
  categorySlug,
  name: { en: `${slug} (en)`, kn: `${slug} (kn)` },
  description: {},
  pricePaise: 4000,
  inStock: true,
  imagePath: null,
  ...extra,
});

const catalogue: Catalogue = {
  categories: [
    { slug: "breads", name: { en: "Breads", kn: "ಬ್ರೆಡ್" }, sort: 1 },
    { slug: "cakes", name: { en: "Cakes" }, sort: 2 },
    { slug: "biscuits", name: { en: "Biscuits" }, sort: 3 },
  ],
  products: [
    product("ladi-pav", "breads", { imagePath: "kesari-oven/ladi-pav.avif" }),
    product("milk-bread", "breads"),
    product("plum-cake", "cakes", { inStock: false }),
    product("gift-box", null),
    product("orphan", "deleted-category"),
  ],
};

const options = {
  locale: "en",
  supabaseUrl: "https://abc.supabase.co",
  productHref: (slug: string) => `/store/kesari-oven/p/${slug}`,
};

describe("buildShelves", () => {
  it("makes one shelf per category with products, in order, then the rest", () => {
    const shelves = buildShelves(catalogue, options);
    expect(shelves.map((s) => [s.slug, s.title])).toEqual([
      ["breads", "Breads"],
      ["cakes", "Cakes"],
      [null, null],
    ]);
    expect(shelves[2]?.items.map((i) => i.key)).toEqual(["gift-box", "orphan"]);
  });

  it("fills each card from the product, in the requested language", () => {
    const [breads] = buildShelves(catalogue, { ...options, locale: "kn" });
    expect(breads?.title).toBe("ಬ್ರೆಡ್");
    expect(breads?.items[0]).toEqual({
      key: "ladi-pav",
      // The cart's Add puts the id in the cart, never the slug.
      productId: "id-ladi-pav",
      name: "ladi-pav (kn)",
      pricePaise: 4000,
      href: "/store/kesari-oven/p/ladi-pav",
      imageSrc:
        "https://abc.supabase.co/storage/v1/object/public/product-images/kesari-oven/ladi-pav.avif",
      inStock: true,
      priority: true,
    });
  });

  it("falls back to English for untranslated names", () => {
    const shelves = buildShelves(catalogue, { ...options, locale: "kn" });
    expect(shelves[1]?.title).toBe("Cakes");
  });

  it("gives priority to the first cards on the page, across shelves", () => {
    const shelves = buildShelves(catalogue, { ...options, priorityCount: 3 });
    expect(shelves.flatMap((s) => s.items.map((i) => i.priority))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it("keeps out-of-stock products, marked", () => {
    const [, cakes] = buildShelves(catalogue, options);
    expect(cakes?.items[0]).toMatchObject({ key: "plum-cake", inStock: false });
  });

  it("returns no shelves for an empty shop", () => {
    expect(
      buildShelves({ categories: catalogue.categories, products: [] }, options),
    ).toEqual([]);
  });
});

describe("buildCards", () => {
  it("keeps the given order and gives the first cards priority", () => {
    const cards = buildCards(
      [product("b", "cakes"), product("a", "breads"), product("c", null)],
      { ...options, priorityCount: 2 },
    );
    expect(cards.map((c) => [c.key, c.priority])).toEqual([
      ["b", true],
      ["a", true],
      ["c", false],
    ]);
  });
});

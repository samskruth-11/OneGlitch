import { describe, expect, it } from "vitest";
import { SITEMAP_MAX_URLS, sitemapEntries } from "./sitemap";

const site = "https://shop.example";

describe("sitemapEntries", () => {
  it("lists the home page, the legal pages, then each shop's page, categories and products", () => {
    const entries = sitemapEntries(site, [
      { slug: "kesari-oven", categories: ["breads"], products: ["ladi-pav-6"] },
      { slug: "tulasi-kirana", categories: [], products: ["toor-dal-1kg"] },
    ]);
    expect(entries.map((e) => e.url)).toEqual([
      "https://shop.example/",
      "https://shop.example/privacy",
      "https://shop.example/terms",
      "https://shop.example/refunds",
      "https://shop.example/delivery",
      "https://shop.example/store/kesari-oven",
      "https://shop.example/store/kesari-oven/c/breads",
      "https://shop.example/store/kesari-oven/p/ladi-pav-6",
      "https://shop.example/store/tulasi-kirana",
      "https://shop.example/store/tulasi-kirana/p/toor-dal-1kg",
    ]);
  });

  it("lists only the home and legal pages when there are no shops", () => {
    expect(sitemapEntries(site, []).map((e) => e.url)).toEqual([
      "https://shop.example/",
      "https://shop.example/privacy",
      "https://shop.example/terms",
      "https://shop.example/refunds",
      "https://shop.example/delivery",
    ]);
  });

  it("makes absolute URLs whether or not the site URL ends in a slash", () => {
    const [, , , , , shop] = sitemapEntries(`${site}/`, [
      { slug: "kesari-oven", categories: [], products: [] },
    ]);
    expect(shop?.url).toBe("https://shop.example/store/kesari-oven");
  });

  it("never lists checkout, order, search or admin pages", () => {
    const urls = sitemapEntries(site, [
      { slug: "kesari-oven", categories: ["cakes"], products: ["rusk"] },
    ]).map((e) => e.url);
    for (const url of urls) {
      expect(url).not.toMatch(/\/(checkout|order|search|admin)(\/|$)/);
    }
  });

  // One file may hold 50,000 addresses; past that, fail loudly (the build
  // prerenders it) rather than publish a file search engines reject.
  it("holds exactly the limit, and refuses one address more", () => {
    // The home page and 4 legal pages, plus one shop page.
    const fixed = 1 + 4 + 1;
    const shop = (products: number) => ({
      slug: "kesari-oven",
      categories: [],
      products: Array.from({ length: products }, (_, i) => `p-${i}`),
    });
    expect(sitemapEntries(site, [shop(SITEMAP_MAX_URLS - fixed)])).toHaveLength(
      SITEMAP_MAX_URLS,
    );
    expect(() =>
      sitemapEntries(site, [shop(SITEMAP_MAX_URLS - fixed + 1)]),
    ).toThrow("split it with generateSitemaps");
  });
});

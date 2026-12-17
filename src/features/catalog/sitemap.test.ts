import { describe, expect, it } from "vitest";
import { sitemapEntries } from "./sitemap";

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
});

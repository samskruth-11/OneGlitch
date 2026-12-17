import { describe, expect, it } from "vitest";
import { storefrontPathFromUrl } from "./shop-path";

const locales = ["en", "kn", "hi"];
const shopOnly = { shop: "kesari-oven", item: null };
const breads = {
  shop: "kesari-oven",
  item: { kind: "category", slug: "breads" },
};
const rusk = { shop: "kesari-oven", item: { kind: "product", slug: "rusk" } };

describe("storefrontPathFromUrl", () => {
  it.each([
    ["/store/kesari-oven", shopOnly],
    ["/store/kesari-oven/", shopOnly],
    ["/store/kesari-oven/search", shopOnly],
    ["/kn/store/kesari-oven", shopOnly],
    ["/en/store/kesari-oven", shopOnly],
    ["/store/kesari-oven/c/breads", breads],
    ["/kn/store/kesari-oven/c/breads/", breads],
    ["/store/kesari-oven/p/rusk", rusk],
    ["/hi/store/kesari-oven/p/rusk/", rusk],
    // A category or product link with its slug missing is just the shop.
    ["/store/kesari-oven/c", shopOnly],
    ["/store/kesari-oven/p", shopOnly],
    // A section the shop doesn't have.
    ["/store/kesari-oven/x/rusk", shopOnly],
  ])("reads %s", (path, expected) => {
    expect(storefrontPathFromUrl(path, locales)).toEqual(expected);
  });

  it.each([
    "/",
    "/kn",
    "/admin",
    "/store",
    "/store/",
    // The old prefix: next.config.ts redirects it before the proxy runs.
    "/s/kesari-oven",
    "/kn/admin",
    // Not one of our locales, so not a shop page (it's a 404 anyway).
    "/xx/store/kesari-oven",
  ])("returns null for %s", (path) => {
    expect(storefrontPathFromUrl(path, locales)).toBeNull();
  });

  it("returns values as written; checking them is the caller's job", () => {
    expect(storefrontPathFromUrl("/store/Bad..Slug/p/X", locales)).toEqual({
      shop: "Bad..Slug",
      item: { kind: "product", slug: "X" },
    });
  });
});

import { describe, expect, it } from "vitest";
import { shopTrail } from "./shop-trail";

const shop = { slug: "kesari-oven", name: "Kesari Oven" };
const base = { shop, allShops: "All shops", href: (path: string) => path };

describe("shopTrail", () => {
  it("ends at the shop on the shop's first page", () => {
    expect(shopTrail(base)).toEqual({
      crumbs: [{ label: "All shops", href: "/#shops" }],
      current: "Kesari Oven",
    });
  });

  it("links the shop on a page under it", () => {
    expect(shopTrail({ ...base, page: "Checkout" })).toEqual({
      crumbs: [
        { label: "All shops", href: "/#shops" },
        { label: "Kesari Oven", href: "/store/kesari-oven" },
      ],
      current: "Checkout",
    });
  });

  it("puts a product's category between the shop and the product", () => {
    const category = { label: "Breads", href: "/store/kesari-oven/c/breads" };
    const { crumbs, current } = shopTrail({
      ...base,
      between: [category],
      page: "Ladi pav",
    });
    expect(crumbs.map((crumb) => crumb.label)).toEqual([
      "All shops",
      "Kesari Oven",
      "Breads",
    ]);
    expect(crumbs[2]).toEqual(category);
    expect(current).toBe("Ladi pav");
  });

  it("passes its own links through the language prefix", () => {
    const { crumbs } = shopTrail({
      ...base,
      href: (path) => `/kn${path}`,
      page: "Checkout",
    });
    expect(crumbs.map((crumb) => crumb.href)).toEqual([
      "/kn/#shops",
      "/kn/store/kesari-oven",
    ]);
  });

  it("treats an empty page name as a page, not as the shop's first page", () => {
    expect(shopTrail({ ...base, page: "" }).crumbs).toHaveLength(2);
  });
});

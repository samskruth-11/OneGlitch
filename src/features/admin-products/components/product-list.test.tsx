import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import type { ProductListItem } from "../admin-product";
import { ProductList } from "./product-list";

const item = (
  id: string,
  name: string,
  more: Partial<ProductListItem> = {},
): ProductListItem => ({
  id,
  slug: id,
  name,
  categoryName: "Breads",
  pricePaise: 4000,
  inStock: true,
  imageSrc: null,
  ...more,
});

const items = [
  item("ladi-pav-6", "Ladi pav (6 pcs)"),
  item("plum-cake", "Plum cake, 500 g", {
    categoryName: "Cakes",
    inStock: false,
    pricePaise: 32000,
  }),
  item("rusk", "Rusk, 300 g", { categoryName: null }),
];

const renderList = (props: { savedSlug?: string; list?: ProductListItem[] }) =>
  renderWithIntl(
    <ProductList
      items={props.list ?? items}
      editHref={(i) => `/admin/kesari-oven/products/${i.id}`}
      newHref="/admin/kesari-oven/products/new"
      savedSlug={props.savedSlug}
    />,
  );

describe("ProductList", () => {
  it("lists each product as a link to its edit page, named by the product", () => {
    renderList({});
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(
      within(rows[0]!).getByRole("link", { name: "Ladi pav (6 pcs)" }),
    ).toHaveAttribute("href", "/admin/kesari-oven/products/ladi-pav-6");
    expect(within(rows[0]!).getByText("₹40")).toBeVisible();
  });

  it("says how many products there are and how many are sold out", () => {
    renderList({});
    expect(screen.getByText("3 products, 1 sold out")).toBeVisible();
  });

  it("marks sold-out products and products without a category", () => {
    renderList({});
    const [, plum, rusk] = screen.getAllByRole("listitem");
    expect(within(plum!).getByText("Sold out")).toBeVisible();
    expect(within(rusk!).getByText("No category")).toBeVisible();
    expect(screen.getAllByText("Sold out")).toHaveLength(1);
  });

  it("announces the product just saved", () => {
    renderList({ savedSlug: "plum-cake" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Saved “Plum cake, 500 g”.",
    );
  });

  it("announces nothing for a saved slug it doesn't list", () => {
    renderList({ savedSlug: "not-here" });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("invites the first product when there are none", () => {
    renderList({ list: [] });
    expect(
      screen.getByRole("heading", { name: "No products yet" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Add product" })).toHaveAttribute(
      "href",
      "/admin/kesari-oven/products/new",
    );
  });
});

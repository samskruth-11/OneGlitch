import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ShopRows } from "./shop-rows";

const tile = (colour: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="${colour}"/></svg>`)}`;

const shops = [
  {
    name: "Kesari Oven",
    city: "Hubballi",
    description: "Breads, Cakes, Biscuits",
    href: "/store/kesari-oven",
    openLabel: "Open Kesari Oven",
    photos: [tile("wheat"), tile("peru"), tile("tan")],
  },
  {
    name: "Mallige Flowers",
    city: "Mysuru",
    description: "Loose flowers",
    href: "/store/mallige-flowers",
    openLabel: "Open Mallige Flowers",
    photos: [tile("white")],
  },
];

describe("ShopRows", () => {
  it("gives each shop one link, named by the shop", () => {
    render(<ShopRows shops={shops} />);

    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    const link = within(rows[0]!).getByRole("link");
    expect(link).toHaveAccessibleName("Kesari Oven");
    expect(link).toHaveAttribute("href", "/store/kesari-oven");
    // "Open Kesari Oven" and the photos are decoration: one link per row.
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("says where the shop is and what it sells", () => {
    render(<ShopRows shops={shops} />);

    const row = screen.getAllByRole("listitem")[0]!;
    expect(within(row).getByText("Hubballi")).toBeVisible();
    expect(within(row).getByText("Breads, Cakes, Biscuits")).toBeVisible();
  });

  it("shows the photos it has, hidden from screen readers", () => {
    const { container } = render(<ShopRows shops={shops} />);

    const rows = container.querySelectorAll("li");
    expect(rows[0]!.querySelectorAll("img")).toHaveLength(3);
    expect(rows[1]!.querySelectorAll("img")).toHaveLength(1);
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });
});

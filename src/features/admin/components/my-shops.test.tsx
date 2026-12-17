import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import { MyShops } from "./my-shops";

describe("MyShops", () => {
  it("lists each shop with the user's role and a way to its orders", () => {
    renderWithIntl(
      <MyShops
        shops={[
          { id: "1", slug: "kesari-oven", name: "Kesari Oven", role: "owner" },
          {
            id: "2",
            slug: "tulasi-kirana",
            name: "Tulasi Kirana",
            role: "staff",
          },
        ]}
      />,
    );

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Kesari Oven", "Tulasi Kirana"]);
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getByText("Staff")).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("link", { name: "Orders" })
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/admin/kesari-oven/orders", "/admin/tulasi-kirana/orders"]);
  });

  it("leads to each shop's products too", () => {
    renderWithIntl(
      <MyShops
        shops={[
          { id: "1", slug: "kesari-oven", name: "Kesari Oven", role: "owner" },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: "Products" })).toHaveAttribute(
      "href",
      "/admin/kesari-oven/products",
    );
  });

  it("says who can help when the account has no shop", () => {
    renderWithIntl(<MyShops shops={[]} />);
    expect(
      screen.getByRole("heading", { name: "No shop on this account yet" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

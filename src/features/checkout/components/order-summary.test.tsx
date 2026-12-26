import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { cartView } from "@/features/cart/cart-view";
import {
  bakeryProducts as products,
  idOf,
} from "@/features/cart/test-fixtures";
import { renderWithIntl } from "@/features/i18n/test-utils";
import { OrderSummary } from "./order-summary";

describe("OrderSummary", () => {
  it("lists each ordered line with its quantity and total, then the total", () => {
    const view = cartView(
      [
        { productId: idOf("ladi-pav"), quantity: 2 },
        { productId: idOf("milk-bread"), quantity: 1 },
      ],
      products,
    );
    renderWithIntl(<OrderSummary view={view} />);

    expect(
      screen.getByRole("heading", { name: "Your order" }),
    ).toBeInTheDocument();
    // Two products (2 + 1 units): 2 items.
    expect(screen.getByText("2 items")).toBeInTheDocument();
    const [pav, bread] = screen.getAllByRole("listitem");
    expect(pav).toHaveTextContent("Ladi pav (6 pcs) × 2₹80");
    expect(bread).toHaveTextContent("Milk bread, 400 g × 1₹45.50");
    expect(screen.getByText("Total").nextElementSibling).toHaveTextContent(
      "₹125.50",
    );
    expect(screen.queryByText("Not in this order")).toBeNull();
  });

  it("shows what's left out, outside the total", () => {
    const view = cartView(
      [
        { productId: idOf("ladi-pav"), quantity: 1 },
        { productId: idOf("plum-cake"), quantity: 1 },
        { productId: idOf("old-rusk"), quantity: 2 },
      ],
      products,
    );
    renderWithIntl(<OrderSummary view={view} />);

    const leftOut = screen.getByRole("heading", {
      name: "Not in this order",
    }).parentElement!;
    expect(
      within(leftOut)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Plum cake, 500 g: sold out today",
      "An item this shop no longer sells",
    ]);
    expect(screen.getByText("1 item")).toBeInTheDocument();
    expect(screen.getByText("Total").nextElementSibling).toHaveTextContent(
      "₹40",
    );
  });
});

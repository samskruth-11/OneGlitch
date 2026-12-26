import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { quantityOf } from "../cart";
import { useCartStore } from "../cart-store";
import { idOf } from "../test-fixtures";
import { AddToCart } from "./add-to-cart";

const PAV = idOf("ladi-pav");

afterEach(() => {
  act(() => useCartStore.setState({ carts: {} }));
  localStorage.clear();
});

const inCart = () =>
  quantityOf(useCartStore.getState().carts, "kesari-oven", PAV);

const renderControl = (appearance?: "card" | "page") =>
  render(
    <AddToCart
      shop="kesari-oven"
      productId={PAV}
      name="Ladi pav"
      appearance={appearance}
    />,
  );

describe("AddToCart", () => {
  it("adds one, then becomes a stepper with focus on its +", () => {
    renderControl();

    fireEvent.click(
      screen.getByRole("button", { name: "Add Ladi pav to cart" }),
    );
    expect(inCart()).toBe(1);
    const more = screen.getByRole("button", { name: "One more Ladi pav" });
    expect(more).toHaveFocus();

    fireEvent.click(more);
    expect(inCart()).toBe(2);
  });

  it("goes back to Add, with focus, when the last one is removed", () => {
    renderControl();
    fireEvent.click(
      screen.getByRole("button", { name: "Add Ladi pav to cart" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove Ladi pav" }));
    expect(inCart()).toBe(0);
    expect(
      screen.getByRole("button", { name: "Add Ladi pav to cart" }),
    ).toHaveFocus();
  });

  it("follows changes made elsewhere without taking focus", () => {
    renderControl();
    const add = screen.getByRole("button", { name: "Add Ladi pav to cart" });

    act(() => useCartStore.getState().setQuantity("kesari-oven", PAV, 3));
    expect(
      screen.getByRole("group", { name: "Quantity of Ladi pav" }),
    ).toHaveTextContent("3");
    expect(document.body).toHaveFocus();
    expect(add).not.toBeInTheDocument();
  });

  it("says Add to cart in words on the product page", () => {
    renderControl("page");

    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(inCart()).toBe(1);
  });
});

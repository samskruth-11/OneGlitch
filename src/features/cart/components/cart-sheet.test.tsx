import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useCartStore } from "../cart-store";
import { bakeryProducts } from "../test-fixtures";
import { CartSheet } from "./cart-sheet";

afterEach(() => {
  act(() => useCartStore.setState({ carts: {} }));
  localStorage.clear();
});

const renderSheet = () =>
  render(
    <CartSheet
      shopName="Kesari Oven"
      shopSlug="kesari-oven"
      products={[]}
      checkoutHref="/store/kesari-oven/checkout"
    />,
  );

describe("CartSheet's button", () => {
  it("shows a saved cart without bumping or announcing it", () => {
    useCartStore.setState({
      carts: { "kesari-oven": [{ slug: "ladi-pav", quantity: 3 }] },
    });
    renderSheet();

    // 3 of one product is 1 item.
    expect(
      screen.getByRole("button", { name: "Cart, 1 item" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1")).not.toHaveAttribute("data-bump");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("stays quiet when one more of a product already in the cart is added", () => {
    renderSheet();
    act(() => useCartStore.getState().add("kesari-oven", "ladi-pav"));
    const badge = screen.getByText("1");

    act(() => useCartStore.getState().add("kesari-oven", "ladi-pav"));
    expect(
      screen.getByRole("button", { name: "Cart, 1 item" }),
    ).toBeInTheDocument();
    // The badge replays its bump by remounting (a new `key`); the same node
    // means no replay.
    expect(screen.getByText("1")).toBe(badge);
    expect(screen.getByRole("status")).toHaveTextContent("1 item in your cart");
  });

  it("bumps and announces after an add, announces after a removal", () => {
    renderSheet();

    act(() => useCartStore.getState().add("kesari-oven", "ladi-pav"));
    expect(screen.getByText("1")).toHaveAttribute("data-bump", "true");
    expect(screen.getByRole("status")).toHaveTextContent("1 item in your cart");

    act(() =>
      useCartStore.getState().setQuantity("kesari-oven", "ladi-pav", 0),
    );
    expect(screen.getByRole("button", { name: "Cart" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Your cart is empty");
  });

  it("offers checkout only when something can be ordered", () => {
    useCartStore.setState({
      carts: { "kesari-oven": [{ slug: "plum-cake", quantity: 1 }] },
    });
    render(
      <CartSheet
        shopName="Kesari Oven"
        shopSlug="kesari-oven"
        products={bakeryProducts}
        checkoutHref="/store/kesari-oven/checkout"
        defaultOpen
      />,
    );
    expect(screen.queryByRole("link", { name: "Go to checkout" })).toBeNull();

    act(() => useCartStore.getState().add("kesari-oven", "ladi-pav"));
    const link = screen.getByRole("link", { name: "Go to checkout" });
    expect(link).toHaveAttribute("href", "/store/kesari-oven/checkout");
    // A link, not a button in disguise: no type="button" from SheetClose.
    expect(link).not.toHaveAttribute("type");
  });

  it("ignores other shops' carts", () => {
    renderSheet();

    act(() => useCartStore.getState().add("mallige-flowers", "jasmine"));
    expect(screen.getByRole("button", { name: "Cart" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

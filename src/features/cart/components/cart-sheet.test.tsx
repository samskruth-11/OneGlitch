import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useCartStore } from "../cart-store";
import { bakeryProducts, idOf } from "../test-fixtures";
import { CartSheet } from "./cart-sheet";

const PAV = idOf("ladi-pav");

afterEach(() => {
  act(() => useCartStore.setState({ carts: {}, legacy: {} }));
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
      carts: { "kesari-oven": [{ productId: PAV, quantity: 3 }] },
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
    act(() => useCartStore.getState().add("kesari-oven", PAV));
    const badge = screen.getByText("1");

    act(() => useCartStore.getState().add("kesari-oven", PAV));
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

    act(() => useCartStore.getState().add("kesari-oven", PAV));
    expect(screen.getByText("1")).toHaveAttribute("data-bump", "true");
    expect(screen.getByRole("status")).toHaveTextContent("1 item in your cart");

    act(() => useCartStore.getState().setQuantity("kesari-oven", PAV, 0));
    expect(screen.getByRole("button", { name: "Cart" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Your cart is empty");
  });

  it("offers checkout only when something can be ordered", () => {
    useCartStore.setState({
      carts: { "kesari-oven": [{ productId: idOf("plum-cake"), quantity: 1 }] },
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

    act(() => useCartStore.getState().add("kesari-oven", PAV));
    const link = screen.getByRole("link", { name: "Go to checkout" });
    expect(link).toHaveAttribute("href", "/store/kesari-oven/checkout");
    // A link, not a button in disguise: no type="button" from SheetClose.
    expect(link).not.toHaveAttribute("type");
  });

  it("ignores other shops' carts", () => {
    renderSheet();

    act(() => useCartStore.getState().add("mallige-flowers", idOf("jasmine")));
    expect(screen.getByRole("button", { name: "Cart" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

// A cart saved before carts held product ids names products by slug.
describe("CartSheet with a cart saved by slug", () => {
  it("turns it into the same products by id once the products are known", () => {
    useCartStore.setState({
      legacy: { "kesari-oven": [{ slug: "milk-bread", quantity: 2 }] },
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

    expect(useCartStore.getState().carts).toEqual({
      "kesari-oven": [{ productId: idOf("milk-bread"), quantity: 2 }],
    });
    expect(useCartStore.getState().legacy).toEqual({});
    expect(screen.getByText("Milk bread, 400 g")).toBeInTheDocument();
  });

  it("waits while the shop's products aren't known, dropping nothing", () => {
    useCartStore.setState({
      legacy: { "kesari-oven": [{ slug: "milk-bread", quantity: 2 }] },
    });
    renderSheet();
    expect(useCartStore.getState().legacy).toEqual({
      "kesari-oven": [{ slug: "milk-bread", quantity: 2 }],
    });
  });
});

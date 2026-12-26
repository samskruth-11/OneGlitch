import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { cartView } from "@/features/cart/cart-view";
import {
  bakeryProducts as products,
  idOf,
} from "@/features/cart/test-fixtures";
import { renderWithIntl } from "@/features/i18n/test-utils";
import type { PaidOrder } from "../use-place-order";
import { CheckoutView, type CheckoutViewProps } from "./checkout-view";

function renderView(props: Partial<CheckoutViewProps>) {
  return renderWithIntl(
    <CheckoutView
      view={cartView([], products)}
      shopName="Kesari Oven"
      shopHref="/store/kesari-oven"
      onSubmit={vi.fn()}
      paid={null}
      {...props}
    />,
  );
}

const payButton = () => screen.queryByRole("button", { name: /^Pay / });

describe("CheckoutView", () => {
  it("shows the summary and the delivery form, with Pay and the total", () => {
    renderView({
      view: cartView([{ productId: idOf("ladi-pav"), quantity: 2 }], products),
    });

    expect(screen.getByRole("heading", { name: "Your order" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Delivery details" }),
    ).toBeVisible();
    expect(
      screen.getByText("Delivery only: Kesari Oven brings your order to you."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Pay ₹80" })).toBeVisible();
  });

  it("leads an empty cart back to the shop", () => {
    renderView({});

    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to the shop" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
    expect(payButton()).toBeNull();
  });

  // A reload after paying lands on the empty cart.
  it("offers the last order paid in this tab beside an empty cart", () => {
    const lastOrderHref = "/store/kesari-oven/order/0123456789abcdef";
    renderView({ lastOrderHref });

    expect(
      screen.getByRole("link", { name: "Track your last order" }),
    ).toHaveAttribute("href", lastOrderHref);
    expect(
      screen.getByRole("link", { name: "Back to the shop" }),
    ).toBeVisible();
  });

  // An earlier payment went through without the page hearing.
  it("shows the order already paid for instead of the form", () => {
    const alreadyPaidHref = "/store/kesari-oven/order/0123456789abcdef";
    // The paid order's items have left the cart: here, all of it.
    renderView({ view: cartView([], products), alreadyPaidHref });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Your payment already went through");
    expect(alert).toHaveTextContent(
      "Your earlier payment to Kesari Oven was successful, so we didn’t take another.",
    );
    expect(alert).not.toHaveTextContent("still in your cart");
    expect(
      screen.getByRole("link", { name: "Track your order" }),
    ).toHaveAttribute("href", alreadyPaidHref);
    expect(
      screen.getByRole("link", { name: "Continue shopping" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
    expect(payButton()).toBeNull();
  });

  // What was added after that payment is kept.
  it("says what's still in the cart when the paid order didn't hold all of it", () => {
    renderView({
      view: cartView([{ productId: idOf("ladi-pav"), quantity: 1 }], products),
      alreadyPaidHref: "/store/kesari-oven/order/0123456789abcdef",
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "What you added after it isn’t in that order: it’s still in your cart.",
    );
    expect(payButton()).toBeNull();
  });

  it("says so when nothing in the cart can be ordered today", () => {
    renderView({
      view: cartView([{ productId: idOf("plum-cake"), quantity: 1 }], products),
    });

    expect(
      screen.getByRole("heading", {
        name: "Nothing here can be ordered today",
      }),
    ).toBeVisible();
    expect(payButton()).toBeNull();
  });

  it("shows the payment screen once paid, even though the cart is empty", () => {
    // The cart is emptied on payment; PaymentSuccess has its own copy.
    renderView({
      view: cartView([], products),
      paid: paidOrder("paid"),
    });

    expect(
      screen.getByRole("heading", { name: "Payment successful" }),
    ).toHaveFocus();
    expect(
      screen.getByRole("link", { name: "Continue shopping" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
    expect(payButton()).toBeNull();
  });
});

function paidOrder(status: PaidOrder["status"]): PaidOrder {
  return {
    order: { orderId: "o1", viewToken: "t1", totalPaise: 8400 },
    status,
    lines: [
      { productId: idOf("ladi-pav"), name: "Ladi pav (6 pcs)", quantity: 2 },
    ],
    customer: {
      name: "Asha Rao",
      phone: "9876543210",
      email: "asha@example.com",
      house: "12",
      street: "2nd Cross",
      landmark: "",
      pinCode: "580021",
    },
  };
}

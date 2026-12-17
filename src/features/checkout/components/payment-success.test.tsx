import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import type { PaidOrder } from "../use-place-order";
import { PaymentSuccess } from "./payment-success";

const paid: PaidOrder = {
  order: {
    orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
    viewToken: "t1",
    totalPaise: 12550,
  },
  confirmed: true,
  lines: [
    { slug: "ladi-pav", name: "Ladi pav (6 pcs)", quantity: 2 },
    { slug: "milk-bread", name: "Milk bread, 400 g", quantity: 1 },
  ],
  customer: {
    name: "Asha Rao",
    phone: "9876543210",
    email: "asha@example.com",
    house: "12, Sai Residency",
    street: "2nd Cross, Vidyanagar",
    landmark: "Near the bus stop",
    pinCode: "580021",
  },
};

const renderSuccess = (props: Partial<PaidOrder> = {}) =>
  renderWithIntl(
    <PaymentSuccess
      paid={{ ...paid, ...props }}
      shopName="Kesari Oven"
      shopHref="/store/kesari-oven"
    />,
  );

describe("PaymentSuccess", () => {
  it("says the payment succeeded, focused, and thanks the shopper", () => {
    renderSuccess();
    expect(
      screen.getByRole("heading", { name: "Payment successful" }),
    ).toHaveFocus();
    expect(
      screen.getByText("Thank you, Asha Rao. Kesari Oven has your order."),
    ).toBeVisible();
  });

  it("lists what was ordered, the reference and the amount paid", () => {
    renderSuccess();
    const order = screen.getByRole("region", { name: "Your order" });
    expect(within(order).getByText("Order 0B7C2F4E")).toBeVisible();
    const [pav, bread] = within(order).getAllByRole("listitem");
    expect(pav).toHaveTextContent("Ladi pav (6 pcs)× 2");
    expect(bread).toHaveTextContent("Milk bread, 400 g× 1");
    expect(within(order).getByText("Paid")).toBeVisible();
    expect(within(order).getByText("₹125.50")).toBeVisible();
  });

  it("says where it's going and what happens next", () => {
    renderSuccess();
    expect(screen.getByText("Delivering to")).toBeVisible();
    // The four fields joined as the server saved them: a line each (the
    // element keeps the line breaks; `textContent` shows them as "\n").
    const address = screen.getByText(/^12, Sai Residency/);
    expect(address.textContent).toBe(
      "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021",
    );
    expect(address).toHaveClass("whitespace-pre-line");
    expect(
      screen.getByText(
        "Kesari Oven packs your order and brings it to you. If they have a question, they’ll call you on 98765 43210.",
      ),
    ).toBeVisible();
  });

  it("leaves the landmark's line out when none was given", () => {
    renderSuccess({ customer: { ...paid.customer, landmark: "" } });
    expect(screen.getByText(/^12, Sai Residency/).textContent).toBe(
      "12, Sai Residency\n2nd Cross, Vidyanagar\n580021",
    );
  });

  it("leads to the order's live page first", () => {
    renderSuccess();
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAccessibleName("Track your order");
    expect(links[0]).toHaveAttribute("href", "/store/kesari-oven/order/t1");
  });

  it("leads back to the shop", () => {
    renderSuccess();
    expect(
      screen.getByRole("link", { name: "Continue shopping" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
  });

  it("only says received while our server hasn't confirmed it", () => {
    renderSuccess({ confirmed: false });
    expect(
      screen.getByRole("heading", { name: "Payment received" }),
    ).toHaveFocus();
    expect(
      screen.getByText(
        "Thank you, Asha Rao. We’re confirming your payment with Razorpay; it usually takes a few seconds.",
      ),
    ).toBeVisible();
    expect(screen.queryByText("Paid")).toBeNull();
    expect(screen.getByText("Total")).toBeVisible();
  });
});

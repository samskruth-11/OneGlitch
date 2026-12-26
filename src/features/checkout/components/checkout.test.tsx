import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCartStore } from "@/features/cart/cart-store";
import {
  bakeryProducts as products,
  idOf,
} from "@/features/cart/test-fixtures";
import { renderWithIntl } from "@/features/i18n/test-utils";
import { Checkout } from "./checkout";

// The server actions, the router and Razorpay's window are faked (see
// use-place-order.test).
const {
  placeOrderAction,
  confirmPaymentAction,
  loadRazorpay,
  payWithRazorpay,
} = vi.hoisted(() => ({
  placeOrderAction: vi.fn(),
  confirmPaymentAction: vi.fn(async () => ({ confirmed: true })),
  loadRazorpay: vi.fn(async () => {}),
  payWithRazorpay: vi.fn(),
}));
vi.mock("../server/place-order-action", () => ({ placeOrderAction }));
vi.mock("@/features/payments/server/payment-outcome-action", () => ({
  paymentOutcomeAction: vi.fn(async () => "pending"),
}));
vi.mock("@/features/payments/server/confirm-payment-action", () => ({
  confirmPaymentAction,
}));
vi.mock("@/features/i18n/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/features/payments/razorpay-checkout", () => ({
  loadRazorpay,
  payWithRazorpay,
}));

afterEach(() => {
  act(() => useCartStore.setState({ carts: {} }));
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});

const renderCheckout = () =>
  renderWithIntl(
    <Checkout
      shopSlug="kesari-oven"
      shopName="Kesari Oven"
      shopHref="/store/kesari-oven"
      products={products}
    />,
  );

describe("Checkout", () => {
  it("pays for this shop's saved cart as one order, then empties it", async () => {
    useCartStore.setState({
      carts: { "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 3 }] },
    });
    placeOrderAction.mockResolvedValue({
      ok: true,
      order: { orderId: "o1", viewToken: "t1", totalPaise: 12000 },
      payment: {
        kind: "pay",
        keyId: "rzp_test_FakeKey0123",
        razorpayOrderId: "order_Fake1",
        amountPaise: 12000,
      },
    });
    payWithRazorpay.mockResolvedValue({
      kind: "paid",
      razorpayOrderId: "order_Fake1",
      razorpayPaymentId: "pay_Fake1",
      signature: "f".repeat(64),
    });
    renderCheckout();

    // 3 of one product: 1 item.
    expect(screen.getByText("1 item")).toBeVisible();
    // Razorpay's script is fetched while the form is filled in.
    expect(loadRazorpay).toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: "Your name" }), {
      target: { value: "Asha Rao" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Mobile number" }), {
      target: { value: "98765 43210" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), {
      target: { value: "asha@example.com" },
    });
    fireEvent.change(
      screen.getByRole("textbox", { name: "Flat / house no. and building" }),
      { target: { value: "12, Sai Residency" } },
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Street and area" }), {
      target: { value: "2nd Cross, Vidyanagar" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "PIN code" }), {
      target: { value: "580021" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Pay ₹120" }));

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Payment successful" }),
      ).toBeVisible(),
    );
    expect(placeOrderAction).toHaveBeenCalledWith({
      checkoutKey: expect.any(String),
      shop: "kesari-oven",
      customer: {
        name: "Asha Rao",
        phone: "9876543210",
        email: "asha@example.com",
        // The browser sends the four fields; the landmark was left empty.
        house: "12, Sai Residency",
        street: "2nd Cross, Vidyanagar",
        landmark: "",
        pinCode: "580021",
      },
      lines: [{ productId: idOf("ladi-pav"), quantity: 3 }],
      shownTotalPaise: 12000,
      acceptedQuote: null,
    });
    // The paid screen shows the address as it was saved: a line each.
    expect(screen.getByText(/^12, Sai Residency/)).toHaveTextContent(
      "12, Sai Residency 2nd Cross, Vidyanagar 580021",
    );
    expect(useCartStore.getState().carts).toEqual({});
  });

  it("follows the cart: emptied elsewhere, it says so", () => {
    useCartStore.setState({
      carts: { "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 1 }] },
    });
    renderCheckout();
    expect(screen.getByRole("button", { name: "Pay ₹40" })).toBeVisible();

    act(() =>
      useCartStore.getState().setQuantity("kesari-oven", idOf("ladi-pav"), 0),
    );
    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeVisible();
  });
});

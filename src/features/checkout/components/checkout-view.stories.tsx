import { NextIntlClientProvider } from "next-intl";
import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { cartView } from "@/features/cart/cart-view";
import {
  bakeryProducts as products,
  idOf,
} from "@/features/cart/test-fixtures";
import messages from "@/features/i18n/messages/en.json";
import { CheckoutSkeleton } from "./checkout-skeleton";
import { CheckoutView } from "./checkout-view";

const meta = preview.meta({
  title: "Checkout/CheckoutView",
  component: CheckoutView,
  tags: ["autodocs"],
  // The page's width, so the two-column desktop layout shows on a wide
  // screen and one column on a phone.
  parameters: { layout: "padded" },
  args: {
    view: cartView(
      [
        { productId: idOf("ladi-pav"), quantity: 2 },
        { productId: idOf("milk-bread"), quantity: 1 },
        { productId: idOf("plum-cake"), quantity: 1 },
      ],
      products,
    ),
    shopName: "Kesari Oven",
    shopHref: "/store/kesari-oven",
    onSubmit: fn(async () => undefined),
    paid: null,
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <div className="mx-auto max-w-5xl">
          <Story />
        </div>
      </NextIntlClientProvider>
    ),
  ],
});

export const Default = meta.story({});

export const EmptyCart = meta.story({ args: { view: cartView([], products) } });

/**
 * An empty cart in a tab that has just paid (a reload after "Payment
 * successful"): the order is one tap away.
 */
export const EmptyCartAfterPaying = meta.story({
  args: {
    view: cartView([], products),
    lastOrderHref: "/store/kesari-oven/order/0123456789abcdef0123456789abcdef",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Track your last order" }),
    ).toBeVisible();
  },
});

/**
 * The shopper tapped Pay, but an earlier payment for this checkout had
 * already gone through (approved in a UPI app after Razorpay's window was
 * closed, say). No second payment: what happened, and the way to the order.
 */
export const AlreadyPaid = meta.story({
  args: {
    // That order's items have left the cart: here, all of it.
    view: cartView([], products),
    alreadyPaidHref:
      "/store/kesari-oven/order/0123456789abcdef0123456789abcdef",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Your payment already went through",
    );
    await expect(
      canvas.getByRole("link", { name: "Track your order" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /^Pay / })).toBeNull();
  },
});

/**
 * The same, when the shopper had added something after that payment: only
 * the paid order's items left the cart, and the screen says the rest is
 * still there (the whole cart used to be emptied).
 */
export const AlreadyPaidWithMoreInCart = meta.story({
  args: {
    view: cartView([{ productId: idOf("milk-bread"), quantity: 1 }], products),
    alreadyPaidHref:
      "/store/kesari-oven/order/0123456789abcdef0123456789abcdef",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "it’s still in your cart",
    );
    await expect(
      canvas.getByRole("link", { name: "Continue shopping" }),
    ).toBeVisible();
  },
});

/** Only a sold-out product in the cart: nothing can be ordered today. */
export const NothingOrderable = meta.story({
  args: {
    view: cartView([{ productId: idOf("plum-cake"), quantity: 1 }], products),
  },
});

const paidOrder = {
  order: { orderId: "o1", viewToken: "t1", totalPaise: 12550 },
  status: "paid" as const,
  lines: [
    { productId: idOf("ladi-pav"), name: "Ladi pav (6 pcs)", quantity: 2 },
    { productId: idOf("milk-bread"), name: "Milk bread, 400 g", quantity: 1 },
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

/**
 * After Razorpay's window says it's paid and Razorpay has captured it;
 * focus moves to the heading.
 */
export const Paid = meta.story({
  args: { paid: paidOrder },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Payment successful" }),
    ).toHaveFocus();
  },
});

/**
 * Authorised, not captured yet (or our server couldn't check): never
 * "received"; it turns to "successful" by itself when the capture lands.
 */
export const PaymentOnItsWay = meta.story({
  args: { paid: { ...paidOrder, status: "pending" } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Payment on its way" }),
    ).toHaveFocus();
    await expect(canvas.queryByText(/received/i)).toBeNull();
  },
});

/** Razorpay reported the payment failed: Try again goes back to the form. */
export const PaymentFailed = meta.story({
  args: { paid: { ...paidOrder, status: "failed" } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Your payment didn’t go through" }),
    ).toHaveFocus();
    await expect(
      canvas.getByRole("button", { name: "Try again" }),
    ).toBeVisible();
  },
});

/** The loading state, on the same grid (compare with Default). */
export const Loading = meta.story({
  render: () => <CheckoutSkeleton label="Loading checkout" />,
});

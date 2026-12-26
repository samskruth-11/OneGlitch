import { NextIntlClientProvider } from "next-intl";
import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { PaymentSuccess } from "./payment-success";
import { idOf } from "@/features/cart/test-fixtures";

const meta = preview.meta({
  title: "Checkout/PaymentSuccess",
  component: PaymentSuccess,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    paid: {
      order: {
        orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
        viewToken: "t1",
        totalPaise: 12550,
      },
      status: "paid",
      lines: [
        { productId: idOf("ladi-pav"), name: "Ladi pav (6 pcs)", quantity: 2 },
        {
          productId: idOf("milk-bread"),
          name: "Milk bread, 400 g",
          quantity: 1,
        },
      ],
      customer: {
        name: "Asha Rao",
        phone: "9876543210",
        email: "asha@example.com",
        house: "12, Sai Residency",
        street: "2nd Cross, Vidyanagar",
        landmark: "",
        pinCode: "580021",
      },
    },
    shopName: "Kesari Oven",
    shopHref: "/store/kesari-oven",
    onRetry: fn(),
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/**
 * Razorpay captured the payment: a tick, "Payment successful", the order
 * like a receipt, where it's going, and the way back to the shop.
 */
export const Confirmed = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Payment successful" }),
    ).toHaveFocus();
  },
});

/**
 * Authorised, not captured yet, or our server couldn't check: a clock and
 * "Payment on its way" (never "received"), the total not yet called paid,
 * the cart kept. It turns to "successful" when the capture lands.
 */
export const OnItsWay = meta.story({
  args: {
    paid: { ...meta.input.args!.paid!, status: "pending" },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Payment on its way" }),
    ).toHaveFocus();
    await expect(canvas.getByText("Total")).toBeVisible();
    await expect(canvas.queryByText("Paid")).toBeNull();
  },
});

/**
 * Razorpay reported it failed: a cross, what happened to any money, and
 * "Try again" (back to the form, the cart still there) instead of tracking
 * an order that wasn't paid.
 */
export const Failed = meta.story({
  args: {
    paid: { ...meta.input.args!.paid!, status: "failed" },
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(
      canvas.getByRole("heading", { name: "Your payment didn’t go through" }),
    ).toHaveFocus();
    await expect(
      canvas.queryByRole("link", { name: "Track your order" }),
    ).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
});

/** `count` letters with no space or hyphen to break at. */
const unbroken = (count: number) =>
  "Kulkarni".repeat(Math.ceil(count / 8)).slice(0, count);

/**
 * Valid input at the checkout's limits, typed as single words: a
 * 100-letter name, 100- and 150-letter address lines and landmark. In a
 * 320px frame (the narrowest phones) every line wraps inside the card
 * instead of widening the page.
 */
export const LongWords = meta.story({
  args: {
    paid: {
      ...meta.input.args!.paid!,
      lines: [{ productId: idOf("ladi-pav"), name: unbroken(80), quantity: 1 }],
      customer: {
        ...meta.input.args!.paid!.customer,
        name: unbroken(100),
        house: unbroken(100),
        street: unbroken(150),
        landmark: unbroken(100),
      },
    },
  },
  decorators: [
    (Story) => (
      <div data-testid="phone" className="w-80 border-x">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const phone = canvas.getByTestId("phone");
    await expect(phone.scrollWidth).toBeLessThanOrEqual(phone.clientWidth);
  },
});

/** A long order and a long address, as a shopper might type it. */
export const LongOrder = meta.story({
  args: {
    paid: {
      ...meta.input.args!.paid!,
      lines: [
        { productId: idOf("ladi-pav"), name: "Ladi pav (6 pcs)", quantity: 4 },
        {
          productId: idOf("milk-bread"),
          name: "Milk bread, 400 g",
          quantity: 2,
        },
        { productId: idOf("rava-rusk"), name: "Rava rusk, 300 g", quantity: 1 },
        {
          productId: idOf("fruit-cake"),
          name: "Eggless dry fruit cake with cashew and raisins, 500 g",
          quantity: 1,
        },
      ],
      customer: {
        name: "Venkatesh Narayanaswamy Kulkarni",
        phone: "9876543210",
        email: "venkatesh.kulkarni@example.com",
        house: "Flat 304, Third Floor, Sai Krupa Residency, B Wing",
        street: "4th Main Road, behind the old vegetable market, Vidyanagar",
        landmark: "Opposite the Hanuman temple, next to the flour mill",
        pinCode: "580021",
      },
    },
  },
});

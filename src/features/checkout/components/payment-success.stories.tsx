import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { PaymentSuccess } from "./payment-success";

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
        landmark: "",
        pinCode: "580021",
      },
    },
    shopName: "Kesari Oven",
    shopHref: "/store/kesari-oven",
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
 * Our server checked Razorpay's signature: a tick, "Payment successful",
 * the order like a receipt, where it's going, and the way back to the shop.
 */
export const Confirmed = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Payment successful" }),
    ).toHaveFocus();
  },
});

/** Our server couldn't check yet (rare): a clock and "Payment received". */
export const NotYetConfirmed = meta.story({
  args: {
    paid: { ...meta.input.args!.paid!, confirmed: false },
  },
});

/** A long order and a long address, as a shopper might type it. */
export const LongOrder = meta.story({
  args: {
    paid: {
      ...meta.input.args!.paid!,
      lines: [
        { slug: "ladi-pav", name: "Ladi pav (6 pcs)", quantity: 4 },
        { slug: "milk-bread", name: "Milk bread, 400 g", quantity: 2 },
        { slug: "rava-rusk", name: "Rava rusk, 300 g", quantity: 1 },
        {
          slug: "fruit-cake",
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

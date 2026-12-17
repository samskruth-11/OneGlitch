import { NextIntlClientProvider } from "next-intl";
import preview from "../../../../.storybook/preview";
import { cartView } from "@/features/cart/cart-view";
import { bakeryProducts as products } from "@/features/cart/test-fixtures";
import messages from "@/features/i18n/messages/en.json";
import { OrderSummary } from "./order-summary";

const meta = preview.meta({
  title: "Checkout/OrderSummary",
  component: OrderSummary,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <div className="w-80 sm:w-96">
          <Story />
        </div>
      </NextIntlClientProvider>
    ),
  ],
});

/** 2 × ₹40 + ₹45.50 + 2 × ₹90 = ₹305.50. */
export const Default = meta.story({
  args: {
    view: cartView(
      [
        { slug: "ladi-pav", quantity: 2 },
        { slug: "milk-bread", quantity: 1 },
        { slug: "rava-rusk", quantity: 2 },
      ],
      products,
    ),
  },
});

/** A sold-out and a removed product: listed apart, not in the total. */
export const WithItemsLeftOut = meta.story({
  args: {
    view: cartView(
      [
        { slug: "ladi-pav", quantity: 1 },
        { slug: "plum-cake", quantity: 1 },
        { slug: "old-rusk", quantity: 2 },
      ],
      products,
    ),
  },
});

import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { OrderSlip } from "./order-slip";

const meta = preview.meta({
  title: "Landing/OrderSlip",
  component: OrderSlip,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <div className="flex justify-center bg-background py-10">
          <Story />
        </div>
      </NextIntlClientProvider>
    ),
  ],
});

/** Plays once on load (about 3 seconds): the lines write themselves, the
 * PAID stamp lands, the track fills to Packed. Reload the story to replay;
 * with "reduce motion" on, the finished slip shows at once. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("figure", {
        name: "A sample order slip from Kesari Oven, ₹215, paid by UPI and packed.",
      }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("rowheader", { name: "Milk bread, 400 g" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("table")).toHaveTextContent("₹215");
  },
});

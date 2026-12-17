import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { OrderJourney } from "./order-journey";

const meta = preview.meta({
  title: "Landing/OrderJourney",
  component: OrderJourney,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  // Stories can't reach the shop's storage: the first step shows a plain
  // tile where the photo goes.
  args: { pickPhoto: null },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/** Four across from 1024px, two from 640px, one on a phone. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const section = canvas.getByRole("region", {
      name: "How an order travels",
    });
    await expect(section).toHaveAttribute("id", "how-it-works");
    await expect(canvas.getAllByRole("listitem")).toHaveLength(4);
    // The app pictures are pictures: nothing in them can be pressed.
    await expect(canvas.queryAllByRole("button")).toHaveLength(0);
  },
});

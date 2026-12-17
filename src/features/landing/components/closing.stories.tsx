import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { Closing } from "./closing";

const meta = preview.meta({
  title: "Landing/Closing",
  component: Closing,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/** The headline beside the words and buttons from 1024px, under them on a
 * phone. "Contact us to add your shop" is an email with its subject filled
 * in: shops are added by us, there's no sign-up form. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("region", {
        name: "Let your regulars order from home.",
      }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Contact us to add your shop" }),
    ).toHaveAttribute(
      "href",
      "mailto:support@oneglitch.tech?subject=Add%20my%20shop%20to%20OneGlitch",
    );
    await expect(
      canvas.getByRole("link", { name: "Visit a shop first" }),
    ).toHaveAttribute("href", "/#shops");
  },
});

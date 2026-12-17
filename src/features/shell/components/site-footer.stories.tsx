import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { SiteFooter } from "./site-footer";

const meta = preview.meta({
  title: "Shell/SiteFooter",
  component: SiteFooter,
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

/** Five columns from 768px (the name takes two); on a phone the name sits
 * above two columns of links. The theme switch is icons. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const legal = canvas.getByRole("navigation", { name: "Legal" });
    await expect(legal).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Refunds and cancellations" }),
    ).toHaveAttribute("href", "/refunds");
    // "Add your shop" opens an email that already says what it's about.
    await expect(
      canvas.getByRole("link", { name: "Add your shop" }),
    ).toHaveAttribute(
      "href",
      "mailto:support@oneglitch.tech?subject=Add%20my%20shop%20to%20OneGlitch",
    );
    await expect(canvas.getByRole("radio", { name: "Dark" })).toBeVisible();
  },
});

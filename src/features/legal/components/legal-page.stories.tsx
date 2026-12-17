import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { LegalPageView } from "./legal-page";

const meta = preview.meta({
  title: "Legal/LegalPageView",
  component: LegalPageView,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: { page: "privacy" },
  argTypes: {
    page: {
      control: "inline-radio",
      options: ["privacy", "terms", "refunds", "delivery"],
    },
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/** The longest page. The list of four stays on the left from 1024px; on a
 * phone it's a row of pills above the title. */
export const Privacy = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Privacy policy" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Privacy policy" }),
    ).toHaveAttribute("aria-current", "page");
    // {name} and {email} are filled in, and the email is a link.
    await expect(canvas.queryByText(/\{name\}|\{email\}/)).toBeNull();
    await expect(
      canvas.getAllByRole("link", { name: "support@oneglitch.tech" })[0],
    ).toHaveAttribute("href", "mailto:support@oneglitch.tech");
  },
});

export const Terms = meta.story({ args: { page: "terms" } });

export const Refunds = meta.story({ args: { page: "refunds" } });

export const Delivery = meta.story({ args: { page: "delivery" } });

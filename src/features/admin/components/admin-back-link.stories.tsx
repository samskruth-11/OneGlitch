import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { AdminBackLink } from "./admin-back-link";

const meta = preview.meta({
  title: "Admin/AdminBackLink",
  component: AdminBackLink,
  tags: ["autodocs"],
  args: { href: "/admin/kesari-oven/products", children: "Products" },
  decorators: [
    // next-intl's Link reads the language from this provider.
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Products" }),
    ).toHaveAttribute("href", "/admin/kesari-oven/products");
  },
});

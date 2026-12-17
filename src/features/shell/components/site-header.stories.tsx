import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { site } from "@/config/site";
import messages from "@/features/i18n/messages/en.json";
import { SiteHeader } from "./site-header";

const meta = preview.meta({
  title: "Shell/SiteHeader",
  component: SiteHeader,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  decorators: [
    // The header's words and next-intl's Link both read this provider.
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/** The landing and legal pages' header. Below 768px the section links
 * hide; the name, theme menu and "Owner sign in" stay. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: site.name })).toHaveAttribute(
      "href",
      "/",
    );
    const nav = canvas.getByRole("navigation", { name: "Main" });
    await expect(
      canvas.getByRole("link", { name: "How it works" }),
    ).toHaveAttribute("href", "/#how-it-works");
    await expect(nav).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Owner sign in" }),
    ).toHaveAttribute("href", "/admin/login");
  },
});

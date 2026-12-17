import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { Hero } from "./hero";

const meta = preview.meta({
  title: "Landing/Hero",
  component: Hero,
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

/** Words and slip side by side from 1024px; the slip goes under the words
 * on a phone. The slip plays once; there is no replay button. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", {
        level: 1,
        name: "The shop down your road, now open online.",
      }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Visit Kesari Oven" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
    await expect(
      canvas.getByRole("link", { name: "Sign in to your order board" }),
    ).toHaveAttribute("href", "/admin/login");

    await expect(canvas.getByRole("figure")).toBeInTheDocument();
    // Since 14 Dec 2026: no "play again" control under the slip.
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
});

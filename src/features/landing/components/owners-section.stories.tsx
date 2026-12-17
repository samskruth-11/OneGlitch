import { NextIntlClientProvider } from "next-intl";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { OwnersSection } from "./owners-section";

const meta = preview.meta({
  title: "Landing/OwnersSection",
  component: OwnersSection,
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

/** The band in night colours, in either theme (its own data-theme). Text
 * and board side by side from 1024px. Press "Accept order" to move order
 * 4821 along; on a phone the board is a list of three. */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const section = canvas.getByRole("region", {
      name: "Every order, the moment it’s paid",
    });
    await expect(section).toHaveAttribute("data-theme", "dark");
    const signIn = canvas.getByRole("link", { name: "Open the order board" });
    await expect(signIn).toHaveAttribute("href", "/admin/login");

    // The base styles' hairlines and focus ring follow the band's own theme
    // (night-800 and clay-400), even when the page around it is light.
    await expect(getComputedStyle(section).borderTopColor).toBe(
      "rgb(58, 50, 42)",
    );
    // A real Tab press (the first stop in the band), so :focus-visible applies.
    await userEvent.tab();
    await expect(signIn).toHaveFocus();
    await expect(signIn.matches(":focus-visible")).toBe(true);
    // Buttons ease their outline colour in (120 ms), so wait for it to land.
    await waitFor(() =>
      expect(getComputedStyle(signIn).outlineColor).toBe("rgb(229, 138, 94)"),
    );

    // Whichever view the width shows (table or list), move the order once.
    const accept = canvas
      .getAllByRole("button", { name: "Accept order" })
      .find((button) => button.offsetParent !== null)!;
    await userEvent.click(accept);
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Order 4821 is now Accepted.",
    );
  },
});

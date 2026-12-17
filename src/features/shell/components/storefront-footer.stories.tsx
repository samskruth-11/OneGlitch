import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { site } from "@/config/site";
import { StorefrontFooter } from "./storefront-footer";

const meta = preview.meta({
  title: "Shell/StorefrontFooter",
  component: StorefrontFooter,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: { shopName: "Kesari Oven", city: "Hubballi" },
});

/** Stacked on phones; the app's link moves to the right from 640px. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const footer = canvas.getByRole("contentinfo");
    await expect(footer).toHaveTextContent("Kesari Oven · Hubballi");
    // Nothing a shopper sees calls the shop a demo.
    await expect(footer).not.toHaveTextContent(/demo|made up|test mode/i);
    await expect(canvas.getByRole("link", { name: site.name })).toHaveAttribute(
      "href",
      "/",
    );
  },
});

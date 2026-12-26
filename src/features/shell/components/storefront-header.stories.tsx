import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { site } from "@/config/site";
import {
  StorefrontHeader,
  StorefrontHeaderSkeleton,
} from "./storefront-header";

const meta = preview.meta({
  title: "Shell/StorefrontHeader",
  component: StorefrontHeader,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    shopName: "Kesari Oven",
    shopSlug: "kesari-oven",
    cartProducts: [],
    checkoutHref: "/store/kesari-oven/checkout",
  },
});

/**
 * Tab order: the skip link (shown only while focused), the app's name
 * (the way home), the theme menu, the cart.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await userEvent.tab();
    const skip = canvas.getByRole("link", { name: "Skip to content" });
    await expect(skip).toHaveFocus();
    await expect(skip.getBoundingClientRect().width).toBeGreaterThan(1);

    await userEvent.tab();
    const home = canvas.getByRole("link", { name: site.name });
    await expect(home).toHaveFocus();
    await expect(home).toHaveAttribute("href", "/");
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Theme" })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Cart" })).toHaveFocus();
  },
});

/** At 360px, the narrowest phones we design for, the cart stays on screen. */
export const Phone = meta.story({
  decorators: [
    (Story) => (
      <div data-testid="phone" className="w-90 border-x">
        {Story()}
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const phone = canvas.getByTestId("phone").getBoundingClientRect();
    const cart = canvas.getByRole("button", { name: "Cart" });
    await expect(cart.getBoundingClientRect().right).toBeLessThanOrEqual(
      phone.right,
    );
  },
});

/** While the shop loads (an unlisted shop's first visit): no cart yet. */
export const Loading = meta.story({
  render: () => <StorefrontHeaderSkeleton />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: site.name })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Cart" })).toBeNull();
  },
});

import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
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
    shopHref: "/store/kesari-oven",
    cartProducts: [],
    checkoutHref: "/store/kesari-oven/checkout",
  },
});

/**
 * Tab order: the skip link (shown only while focused), the shop's name,
 * the theme menu, the cart.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await userEvent.tab();
    const skip = canvas.getByRole("link", { name: "Skip to content" });
    await expect(skip).toHaveFocus();
    await expect(skip.getBoundingClientRect().width).toBeGreaterThan(1);

    await userEvent.tab();
    await expect(
      canvas.getByRole("link", { name: "Kesari Oven" }),
    ).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Theme" })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Cart" })).toHaveFocus();
  },
});

/** A long name is cut short with "…"; the buttons stay on screen at 360px. */
export const LongName = meta.story({
  args: { shopName: "Sri Lakshmi Venkateshwara Sweets and Bakery" },
  // A 360px frame: the narrowest phones we design for.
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
    const name = canvas.getByRole("link", { name: /Sri Lakshmi/ });
    await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
  },
});

/** While the shop's name loads (an unlisted shop's first visit). */
export const Loading = meta.story({
  render: () => <StorefrontHeaderSkeleton />,
});

import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { CartButton } from "./cart-button";

const meta = preview.meta({
  title: "Cart/CartButton",
  component: CartButton,
  tags: ["autodocs"],
  argTypes: { count: { control: { type: "number", min: 0 } } },
});

/** Before hydration (or with no saved cart): just the bag. */
export const CountUnknown = meta.story({ args: { count: undefined } });

export const Empty = meta.story({ args: { count: 0 } });

/** The badge sits over the bag's corner, inside the 44px touch target. */
export const WithItems = meta.story({
  args: { count: 3 },
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Cart, 3 items" });
    const box = button.getBoundingClientRect();
    await expect(box.width).toBe(44);
    await expect(box.height).toBe(44);
  },
});

/** Past 99 the badge shows "99+"; screen readers still hear the exact count. */
export const ManyItems = meta.story({
  args: { count: 120 },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Cart, 120 items" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("99+")).toBeInTheDocument();
  },
});

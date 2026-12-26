import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { useCartStore } from "../cart-store";
import { idOf } from "../test-fixtures";
import { AddToCart } from "./add-to-cart";

const PAV = idOf("ladi-pav");

// Each story starts from an empty cart (the project-level beforeEach in
// .storybook/preview.tsx).
const meta = preview.meta({
  title: "Cart/AddToCart",
  component: AddToCart,
  tags: ["autodocs"],
  args: { shop: "kesari-oven", productId: PAV, name: "Ladi pav" },
});

/**
 * A button's drawn width, and the width of what a thumb can hit: the
 * drawn box plus an invisible `::after` ring around it, if it has one.
 */
function sizes(button: HTMLElement) {
  const drawn = button.getBoundingClientRect().width;
  const ring = getComputedStyle(button, "::after");
  const grows = ring.position === "absolute" ? -parseFloat(ring.left) : 0;
  return { drawn, target: drawn + 2 * grows };
}

/**
 * On a card: a small round + over the photo (36px drawn, a 44px target),
 * then a compact stepper of the same height. By keyboard, Enter adds one
 * and focus lands on the stepper's +; pressing − at 1 brings Add back,
 * focused.
 */
export const OnACard = meta.story({
  decorators: [
    (Story) => (
      <div className="relative size-44 rounded-lg bg-muted">
        <div className="absolute right-2 bottom-2">
          <Story />
        </div>
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const add = canvas.getByRole("button", { name: "Add Ladi pav to cart" });
    // Smaller on the photo (since 11 Dec 2026), still a 44px target.
    await expect(sizes(add)).toEqual({ drawn: 36, target: 44 });
    add.focus();
    await userEvent.keyboard("{Enter}");
    const more = canvas.getByRole("button", { name: "One more Ladi pav" });
    await expect(more).toHaveFocus();
    await expect(sizes(more)).toEqual({ drawn: 36, target: 44 });

    await userEvent.keyboard("{Enter}");
    await expect(
      canvas.getByRole("group", { name: "Quantity of Ladi pav" }),
    ).toHaveTextContent("2");

    await userEvent.click(
      canvas.getByRole("button", { name: "One fewer Ladi pav" }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Remove Ladi pav" }),
    );
    await expect(
      canvas.getByRole("button", { name: "Add Ladi pav to cart" }),
    ).toHaveFocus();
  },
});

/** On the product page and the quick view: the full-width button. */
export const OnThePage = meta.story({
  args: { appearance: "page" },
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add to cart" }));
    const stepper = canvas.getByRole("group", { name: "Quantity of Ladi pav" });
    // Same width as the button it replaced, so nothing shifts.
    await expect(stepper.getBoundingClientRect().width).toBe(320);
  },
});

/** Already in the cart (a saved cart, or added elsewhere). */
export const AlreadyInCart = meta.story({
  beforeEach: () => {
    useCartStore.setState({
      carts: { "kesari-oven": [{ productId: PAV, quantity: 3 }] },
    });
  },
});

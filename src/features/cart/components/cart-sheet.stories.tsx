import { expect, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { useCartStore } from "../cart-store";
import { bakeryProducts, idOf } from "../test-fixtures";
import { CartSheet } from "./cart-sheet";

const meta = preview.meta({
  title: "Cart/CartSheet",
  component: CartSheet,
  tags: ["autodocs"],
  args: {
    shopName: "Kesari Oven",
    shopSlug: "kesari-oven",
    // No photos (imageSrc null): stories can't reach the shop's storage.
    products: bakeryProducts,
    checkoutHref: "/store/kesari-oven/checkout",
  },
  // Each story starts from an empty cart (the project-level beforeEach in
  // .storybook/preview.tsx).
});

/**
 * Adding to the cart (as the product buttons do): the badge shows the count
 * and bumps, and the hidden status line says the new count.
 */
export const AfterAdding = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Cart" })).toBeVisible();
    useCartStore.getState().add("kesari-oven", idOf("ladi-pav"));
    useCartStore.getState().add("kesari-oven", idOf("milk-bread"));

    await expect(
      await canvas.findByRole("button", { name: "Cart, 2 items" }),
    ).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "2 items in your cart",
    );
    await expect(canvas.getByText("2")).toHaveAttribute("data-bump", "true");

    // Another shop's cart doesn't show here.
    useCartStore.getState().add("mallige-flowers", idOf("jasmine-string"));
    await expect(
      canvas.getByRole("button", { name: "Cart, 2 items" }),
    ).toBeVisible();
  },
});

/**
 * The button opens the cart; "Browse products" closes it and focus goes
 * back to the button, so a keyboard user carries on where they were.
 */
export const Empty = meta.story({
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Cart" });
    await userEvent.click(button);

    const sheet = await screen.findByRole("dialog", { name: "Your cart" });
    await expect(sheet).toHaveAccessibleDescription(
      "Delivery only, from Kesari Oven.",
    );
    await expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Browse products" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(button).toHaveFocus();
  },
});

/** Open from the start, so the accessibility check runs on the open sheet. */
export const Open = meta.story({ args: { defaultOpen: true } });

/**
 * Every kind of line: two available (priced, with steppers), one sold out
 * today (kept, outside the subtotal) and one the shop no longer sells.
 * Subtotal: 2 × ₹40 + 1 × ₹45.50 = ₹125.50. The stepper changes the line
 * and the subtotal; Remove takes the sold-out line out. "Go to checkout"
 * links to the shop's checkout.
 */
export const WithItems = meta.story({
  args: { defaultOpen: true },
  beforeEach: () => {
    useCartStore.setState({
      carts: {
        "kesari-oven": [
          { productId: idOf("ladi-pav"), quantity: 2 },
          { productId: idOf("milk-bread"), quantity: 1 },
          { productId: idOf("plum-cake"), quantity: 1 },
          { productId: idOf("old-rusk"), quantity: 3 },
        ],
      },
    });
  },
  play: async () => {
    const list = await screen.findByRole("list", {
      name: "Items in your cart",
    });
    await expect(list.children).toHaveLength(4);
    await expect(screen.getByText("₹125.50")).toBeVisible();
    await expect(screen.getByText("Sold out today")).toBeVisible();
    await expect(
      screen.getByRole("link", { name: "Go to checkout" }),
    ).toHaveAttribute("href", "/store/kesari-oven/checkout");
    await expect(
      screen.getByText("An item this shop no longer sells"),
    ).toBeVisible();

    await userEvent.click(
      screen.getByRole("button", { name: "One more Milk bread, 400 g" }),
    );
    await expect(screen.getByText("₹171")).toBeVisible();

    await userEvent.click(
      screen.getByRole("button", { name: "Remove Plum cake, 500 g" }),
    );
    await expect(list.children).toHaveLength(3);
  },
});

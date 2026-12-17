import { useState } from "react";
import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Button } from "@/components/ui/button";
import { ProductQuickView } from "./product-quick-view";
import { QuickViewDialog } from "./quick-view-dialog";

// Stand-in for Step 25's add-to-cart controls.
const addToCart = (
  <Button className="w-full" onClick={fn()}>
    Add to cart
  </Button>
);

const meta = preview.meta({
  title: "Catalog/ProductQuickView",
  component: ProductQuickView,
  tags: ["autodocs"],
  // QuickViewDialog uses the App Router (router.back()).
  parameters: { nextjs: { appDirectory: true } },
  args: {
    name: "Black forest cake, 500 g",
    categoryName: "Cakes",
    pricePaise: 45000,
    description:
      "Chocolate sponge layered with whipped cream and cherries, finished with chocolate shavings.",
    imageSrc: null,
    inStock: true,
    href: "/store/kesari-oven/p/black-forest-500g",
    labels: { soldOut: "Sold out today", details: "See full details" },
    action: addToCart,
  },
  // As the route renders it: inside QuickViewDialog, open from the start.
  render: (args) => (
    <QuickViewDialog hasDescription={args.description !== null}>
      <ProductQuickView {...args} />
    </QuickViewDialog>
  ),
});

/**
 * Named by the product, described by its description; Escape closes it by
 * going back in history (the grid's URL).
 */
export const InStock = meta.story({
  play: async () => {
    const dialog = await screen.findByRole("dialog", {
      name: "Black forest cake, 500 g",
    });
    await expect(dialog).toHaveAccessibleDescription(/Chocolate sponge/);
    await expect(
      screen.getByRole("link", { name: "See full details" }),
    ).toHaveAttribute("href", "/store/kesari-oven/p/black-forest-500g");
    // Visible once the pop-in animation (from opacity 0) has run.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add to cart" })).toBeVisible(),
    );

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(getRouter().back).toHaveBeenCalledOnce());
  },
});

/** A badge, no add-to-cart controls; the link to the full page stays. */
export const SoldOut = meta.story({
  args: { name: "Plum cake, 500 g", pricePaise: 32000, inStock: false },
  play: async () => {
    await screen.findByRole("dialog", { name: "Plum cake, 500 g" });
    await waitFor(() =>
      expect(screen.getByText("Sold out today")).toBeVisible(),
    );
    await expect(
      screen.queryByRole("button", { name: "Add to cart" }),
    ).toBeNull();
  },
});

/** No category and no description: the dialog still has its name. */
export const Minimal = meta.story({
  args: {
    name: "Loose jasmine, 100 g",
    categoryName: null,
    description: null,
  },
  play: async () => {
    const dialog = await screen.findByRole("dialog", {
      name: "Loose jasmine, 100 g",
    });
    await expect(dialog).not.toHaveAttribute("aria-describedby");
  },
});

// Stands in for the route: a "card link" that mounts the quick view, as a
// client-side navigation to the product does. The dialog has no trigger.
function OpenFromCard(props: Parameters<typeof ProductQuickView>[0]) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setShown(true)}>
        Black forest cake card
      </Button>
      {shown && (
        <QuickViewDialog hasDescription={props.description !== null}>
          <ProductQuickView {...props} />
        </QuickViewDialog>
      )}
    </>
  );
}

/**
 * Closing gives focus back to the card that opened the dialog, not to
 * <body> (Radix's default is the trigger, and this dialog has none).
 */
export const ReturnsFocusToCard = meta.story({
  render: (args) => <OpenFromCard {...args} />,
  play: async ({ canvas }) => {
    const card = canvas.getByRole("button", {
      name: "Black forest cake card",
    });
    await userEvent.click(card);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(dialog).toContainElement(document.activeElement as HTMLElement),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(card).toHaveFocus());
  },
});

import { ShoppingBag } from "lucide-react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "./button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet";

const meta = preview.meta({
  title: "UI/Sheet",
  component: SheetContent,
  tags: ["autodocs"],
  args: { side: "right" },
  argTypes: { side: { control: "inline-radio", options: ["right", "bottom"] } },
  render: (args) => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">
          <ShoppingBag aria-hidden />
          Cart
        </Button>
      </SheetTrigger>
      <SheetContent {...args}>
        <SheetHeader>
          <SheetTitle>Your cart</SheetTitle>
          <SheetDescription>2 items from Lakshmi Stores</SheetDescription>
        </SheetHeader>
        <ul className="flex flex-col gap-2 text-sm text-body">
          <li>Filter coffee powder, 500 g × 1</li>
          <li>Mysore pak, 250 g × 2</li>
        </ul>
        <SheetFooter>
          <Button className="w-full">Checkout · ₹540.00</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
});

/** The cart from the right. Escape closes it and focus goes back to "Cart". */
export const Right = meta.story({
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("button", { name: "Cart" });
    await userEvent.click(trigger);
    await screen.findByRole("dialog", { name: "Your cart" });

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(trigger).toHaveFocus();
  },
});

/** From the bottom, for phones. A click on the dimmed page closes it. */
export const Bottom = meta.story({
  args: { side: "bottom" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Cart" }));
    await screen.findByRole("dialog", { name: "Your cart" });

    const scrim = document.querySelector<HTMLElement>(
      "[data-slot=dialog-overlay]",
    );
    await userEvent.click(scrim!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
});

/** Open from the start, so the accessibility check runs on the open sheet. */
export const Open = meta.story({
  render: (args) => (
    <Sheet defaultOpen>
      <SheetContent {...args}>
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Narrow the list of products.</SheetDescription>
        </SheetHeader>
        <SheetFooter>
          <Button className="w-full">Show 24 products</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
});

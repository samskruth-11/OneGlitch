import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";

const meta = preview.meta({
  title: "UI/DropdownMenu",
  component: DropdownMenuContent,
  tags: ["autodocs"],
});

const onMarkPacked = fn();

/** An order's actions on the admin page, from an icon button. */
export const Actions = meta.story({
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Order #1042 actions">
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Order #1042</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onMarkPacked}>
          Mark as packed
        </DropdownMenuItem>
        <DropdownMenuItem>Print bill</DropdownMenuItem>
        <DropdownMenuItem disabled>Refund (paid by cash)</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">Cancel order</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  // Keyboard only: open, move, choose; then Escape on a reopened menu.
  play: async ({ canvas }) => {
    onMarkPacked.mockClear();
    const trigger = canvas.getByRole("button", { name: "Order #1042 actions" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");

    const menu = await screen.findByRole("menu");
    const first = screen.getByRole("menuitem", { name: "Mark as packed" });
    await waitFor(() => expect(first).toHaveFocus());

    // ArrowDown skips the disabled Refund item: Print bill, then Cancel order.
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await expect(
      screen.getByRole("menuitem", { name: "Cancel order" }),
    ).toHaveFocus();
    await expect(menu).toBeInTheDocument();

    await userEvent.keyboard("{Home}{Enter}");
    await expect(onMarkPacked).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await expect(trigger).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await screen.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await expect(trigger).toHaveFocus();
  },
});

function SortMenu({ defaultOpen }: { defaultOpen?: boolean }) {
  const [sort, setSort] = useState("popular");
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">Sort</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>Sort products by</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort} onValueChange={setSort}>
          <DropdownMenuRadioItem value="popular">Popular</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="price-asc">
            Price: low to high
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="price-desc">
            Price: high to low
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One choice from a list; the chosen one is ticked and announced as checked. */
export const Choice = meta.story({
  render: () => <SortMenu />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sort" }));
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Price: low to high" }),
    );
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    await userEvent.click(canvas.getByRole("button", { name: "Sort" }));
    await expect(
      await screen.findByRole("menuitemradio", { name: "Price: low to high" }),
    ).toBeChecked();
    await expect(
      screen.getByRole("menuitemradio", { name: "Popular" }),
    ).not.toBeChecked();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
});

/** Open from the start, so the accessibility check runs on the open menu. */
export const Open = meta.story({ render: () => <SortMenu defaultOpen /> });

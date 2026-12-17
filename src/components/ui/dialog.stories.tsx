import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "./button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog";

// The stories' `play` functions are the Dialog's tests: they run in real
// Chromium (npm run test:storybook, CI), where focus, portals and Escape
// behave as they do for a shopper.
const meta = preview.meta({
  title: "UI/Dialog",
  component: Dialog,
  tags: ["autodocs"],
  args: { onOpenChange: fn() },
  render: (args) => (
    <Dialog {...args}>
      <DialogTrigger asChild>
        <Button variant="outline">Remove item</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove Filter coffee powder?</DialogTitle>
          <DialogDescription>
            It will be taken out of your cart. You can add it again later.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Keep it</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button variant="destructive">Remove</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
});

const focused = () => document.activeElement as HTMLElement;

/** Opens on click, moves focus inside, closes on Escape and gives focus back. */
export const Confirm = meta.story({
  play: async ({ canvas, args }) => {
    const trigger = canvas.getByRole("button", { name: "Remove item" });
    await userEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", {
      name: "Remove Filter coffee powder?",
    });
    await expect(dialog).toHaveAccessibleDescription(
      "It will be taken out of your cart. You can add it again later.",
    );
    await waitFor(() => expect(dialog).toContainElement(focused()));

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(args.onOpenChange).toHaveBeenLastCalledWith(false);
    await expect(trigger).toHaveFocus();
  },
});

/** Tab stays inside the dialog; an action button closes it. */
export const KeepsFocusInside = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove item" }));
    const dialog = await screen.findByRole("dialog");

    // More Tabs than there are buttons: focus wraps around, never reaching the page.
    for (let i = 0; i < 4; i++) {
      await userEvent.tab();
      await expect(dialog).toContainElement(focused());
    }

    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
});

/**
 * `size="lg"` (768px max), with more content than fits: the dialog stops
 * 16px from the top and bottom of the screen and scrolls inside.
 */
export const LargeAndTall = meta.story({
  render: () => (
    <Dialog defaultOpen>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Delivery areas</DialogTitle>
          <DialogDescription>
            Where Kesari Oven delivers today.
          </DialogDescription>
        </DialogHeader>
        {Array.from({ length: 40 }, (_, i) => (
          <p key={i}>Area {i + 1}</p>
        ))}
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog", {
      name: "Delivery areas",
    });
    const box = dialog.getBoundingClientRect();
    await expect(box.width).toBeLessThanOrEqual(768);
    await expect(box.height).toBeLessThanOrEqual(window.innerHeight - 32 + 1);
    await expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight);
    await expect(getComputedStyle(dialog).overflowY).toBe("auto");
  },
});

/** Open from the start, so the accessibility check runs on the open dialog. */
export const Open = meta.story({
  render: () => (
    <Dialog defaultOpen>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delivery slots</DialogTitle>
          <DialogDescription>
            Orders placed before 6 pm arrive the same evening.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button>Got it</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
});

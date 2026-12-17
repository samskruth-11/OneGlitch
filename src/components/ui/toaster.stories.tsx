import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "./button";
import { toast, Toaster } from "./toaster";

const onUndo = fn();

const meta = preview.meta({
  title: "UI/Toast",
  component: Toaster,
  tags: ["autodocs"],
  // Sonner keeps one list of toasts for the whole page, so each story
  // starts by clearing the last story's toasts.
  beforeEach: async () => {
    toast.dismiss();
    await waitFor(() =>
      expect(document.querySelector("[data-sonner-toast]")).toBeNull(),
    );
  },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
});

const addToCart = (
  <Button
    onClick={() =>
      toast("Added to cart", {
        description: "Filter coffee powder, 500 g",
        action: { label: "Undo", onClick: onUndo },
      })
    }
  >
    Add to cart
  </Button>
);

/**
 * Confirms an action, with a way to undo it. The message appears in a
 * labelled live region, so screen readers read it without moving focus. The
 * story ends with the toast showing, so the accessibility check covers it.
 */
export const WithAction = meta.story({
  render: () => addToCart,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add to cart" }));
    const region = screen.getByRole("region", { name: /Notifications/ });
    await waitFor(() => expect(region).toHaveTextContent("Added to cart"));
    await expect(
      canvas.getByRole("button", { name: "Add to cart" }),
    ).toHaveFocus();
  },
});

/** Undo runs the action and closes the toast. */
export const Undo = meta.story({
  render: () => addToCart,
  play: async ({ canvas }) => {
    onUndo.mockClear();
    await userEvent.click(canvas.getByRole("button", { name: "Add to cart" }));
    const region = screen.getByRole("region", { name: /Notifications/ });
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await expect(onUndo).toHaveBeenCalledOnce();
    await waitFor(() => expect(region).not.toHaveTextContent("Added to cart"));
  },
});

/** Something went wrong: red, and the page should show the problem too. */
export const ErrorMessage = meta.story({
  render: () => (
    <Button
      variant="outline"
      onClick={() => toast.error("Couldn't update the cart. Try again.")}
    >
      Update cart
    </Button>
  ),
  play: async ({ canvas }) => {
    toast("Saved");
    await userEvent.click(canvas.getByRole("button", { name: "Update cart" }));
    const error = await screen.findByText(
      "Couldn't update the cart. Try again.",
    );
    const normal = await screen.findByText("Saved");

    // Regression: the error colour once lost to the normal one (same fill).
    const fill = (text: HTMLElement) =>
      getComputedStyle(text.closest("[data-sonner-toast]")!).backgroundColor;
    await expect(fill(error)).not.toBe(fill(normal));
  },
});

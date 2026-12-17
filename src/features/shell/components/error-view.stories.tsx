import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ErrorView } from "./error-view";

const meta = preview.meta({
  title: "Shell/ErrorView",
  component: ErrorView,
  tags: ["autodocs"],
  args: { onRetry: fn() },
});

/** The app's error page (app/error.tsx). */
export const Page = meta.story({
  args: {
    title: "Something went wrong",
    description: "This page didn’t load. Check your connection and try again.",
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
});

/** Inside the shop's frame: the header and the cart stay. */
export const Shop = meta.story({
  args: {
    title: "This shop didn’t load",
    description: "Your cart is safe. Check your connection and try again.",
  },
});

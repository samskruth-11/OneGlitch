import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { OrderStatusSkeleton } from "./order-status-skeleton";

const meta = preview.meta({
  title: "Orders/OrderStatusSkeleton",
  component: OrderStatusSkeleton,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { label: "Loading your order" },
});

/** Announced once as "Loading your order"; the shapes are hidden. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Loading your order",
    );
  },
});

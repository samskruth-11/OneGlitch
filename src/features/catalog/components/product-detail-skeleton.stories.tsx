import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ProductDetailSkeleton } from "./product-detail-skeleton";

const meta = preview.meta({
  title: "Catalog/ProductDetailSkeleton",
  component: ProductDetailSkeleton,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { label: "Loading product" },
});

/** Screen readers hear "Loading product" once; the grey shapes are hidden. */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Loading product",
    );
    for (const shape of canvasElement.querySelectorAll(
      "[data-slot=skeleton]",
    )) {
      await expect(shape).toHaveAttribute("aria-hidden");
    }
  },
});

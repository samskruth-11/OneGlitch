import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ProductGridSkeleton } from "./product-grid-skeleton";

const meta = preview.meta({
  title: "Catalog/ProductGridSkeleton",
  component: ProductGridSkeleton,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="w-full max-w-5xl">{Story()}</div>],
});

/** Screen readers hear "Loading products" once; the grey cards are hidden. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Loading products",
    );
  },
});

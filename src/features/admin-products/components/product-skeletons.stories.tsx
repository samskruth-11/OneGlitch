import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ProductFormSkeleton, ProductListSkeleton } from "./product-skeletons";

const meta = preview.meta({
  title: "Admin/ProductSkeletons",
  component: ProductListSkeleton,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { label: "Loading products" },
  decorators: [
    (Story) => (
      <div className="max-w-3xl">
        <Story />
      </div>
    ),
  ],
});

/** Read as one status, "Loading products", not as empty boxes. */
export const List = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Loading products" }),
    ).toBeVisible();
  },
});

export const Form = meta.story({
  args: { label: "Loading the form" },
  render: (args) => <ProductFormSkeleton {...args} />,
});

import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ProductShelf } from "./product-shelf";

const card = (
  key: string,
  name: string,
  pricePaise: number,
  inStock = true,
) => ({
  key,
  productId: `id-${key}`,
  name,
  pricePaise,
  inStock,
  href: `#${key}`,
  imageSrc: null,
});

const meta = preview.meta({
  title: "Catalog/ProductShelf",
  component: ProductShelf,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="w-full max-w-5xl">{Story()}</div>],
  args: {
    id: "breads",
    title: "Breads",
    items: [
      card("ladi-pav-6", "Ladi pav (6 pcs)", 4000),
      card("milk-bread-400g", "Milk bread, 400 g", 4500),
      card("brown-bread-400g", "Brown bread, 400 g", 5500),
      card("fruit-bun", "Fruit bun", 1500, false),
    ],
  },
});

/** A category's heading names the section; its cards are a list. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const shelf = canvas.getByRole("region", { name: "Breads" });
    await expect(shelf).toBeVisible();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(4);
    await expect(
      canvas.getByRole("heading", { level: 3, name: "Fruit bun" }),
    ).toBeVisible();
  },
});

/** One product: the grid keeps its columns, the card keeps its width. */
export const OneProduct = meta.story({
  args: {
    id: "cakes",
    title: "Cakes",
    items: [card("plum-cake-500g", "Plum cake, 500 g", 32000)],
  },
});

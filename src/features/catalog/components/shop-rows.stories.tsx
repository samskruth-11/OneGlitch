import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ShopRows, ShopRowsSkeleton } from "./shop-rows";

// Stand-in photos: stories can't reach the shop's storage, so each photo is
// a small coloured square.
const tile = (colour: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="${colour}"/></svg>`)}`;

const meta = preview.meta({
  title: "Catalog/ShopRows",
  component: ShopRows,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    shops: [
      {
        name: "Kesari Oven",
        city: "Hubballi",
        description: "Breads, Cakes, Biscuits",
        href: "/store/kesari-oven",
        openLabel: "Open Kesari Oven",
        photos: [tile("#e2c290"), tile("#b9773f"), tile("#5b3a29")],
      },
      {
        name: "Mallige Flowers",
        city: "Mysuru",
        description: "Loose flowers, Garlands, Bouquets",
        href: "/store/mallige-flowers",
        openLabel: "Open Mallige Flowers",
        photos: [tile("#f4efe2"), tile("#e98a2c"), tile("#b3263a")],
      },
      {
        name: "Tulasi Kirana",
        city: "Dharwad",
        description: "Rice and flour, Dals",
        href: "/store/tulasi-kirana",
        openLabel: "Open Tulasi Kirana",
        photos: [tile("#efe6d0")],
      },
    ],
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-6xl">
        <Story />
      </div>
    ),
  ],
});

/** Words then photos on a phone; side by side from 768px. Hover a row:
 * the name underlines and the photos lean in. A shop with fewer photos
 * keeps the same columns. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("link")).toHaveLength(3);
    await expect(
      canvas.getByRole("link", { name: "Kesari Oven" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
  },
});

/** While the shops load: the same rows in grey, announced once. */
export const Loading = meta.story({
  render: () => <ShopRowsSkeleton label="Loading shops" />,
});

import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { ProductDetail } from "./product-detail";

// Stand-in for Step 25's add-to-cart controls.
function AddToCart() {
  return (
    <Button size="lg" className="w-full sm:w-auto" onClick={fn()}>
      Add to cart
    </Button>
  );
}

// The page's trail, as the product page builds it.
function trail(
  product: string,
  shop = "Kesari Oven",
  category: string | null = "Cakes",
) {
  return (
    <Breadcrumb
      label="Breadcrumb"
      crumbs={[
        { label: "All shops", href: "#shops" },
        { label: shop, href: "#shop" },
        ...(category ? [{ label: category, href: "#cakes" }] : []),
      ]}
      current={product}
    />
  );
}

// Stories show the name on a plain tile: photos come from Supabase Storage,
// and story tests shouldn't depend on the network.
const meta = preview.meta({
  title: "Catalog/ProductDetail",
  component: ProductDetail,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    name: "Black forest cake, 500 g",
    categoryName: "Cakes",
    pricePaise: 45000,
    description:
      "Chocolate sponge layered with whipped cream and cherries, finished with chocolate shavings.",
    imageSrc: null,
    inStock: true,
    breadcrumb: trail("Black forest cake, 500 g"),
    facts: [
      ["Delivery", "Across Hubballi"],
      ["Payment", "UPI or card"],
    ],
    labels: { soldOut: "Sold out today" },
    action: <AddToCart />,
  },
});

/** The breadcrumb is a named landmark ending at this page; one h1. */
export const InStock = meta.story({
  play: async ({ canvas }) => {
    const nav = canvas.getByRole("navigation", { name: "Breadcrumb" });
    await expect(nav).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Cakes" })).toHaveAttribute(
      "href",
      "#cakes",
    );
    const current = nav.querySelector("[aria-current=page]");
    await expect(current).toHaveTextContent("Black forest cake, 500 g");
    await expect(
      canvas.getByRole("heading", {
        level: 1,
        name: "Black forest cake, 500 g",
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Add to cart" }),
    ).toBeVisible();
  },
});

/** A badge by the price and no add-to-cart controls. */
export const SoldOut = meta.story({
  args: {
    name: "Plum cake, 500 g",
    breadcrumb: trail("Plum cake, 500 g"),
    pricePaise: 32000,
    inStock: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Sold out today")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Add to cart" }),
    ).toBeNull();
  },
});

/** No description and no category: those lines are left out. */
export const Minimal = meta.story({
  args: {
    name: "Loose jasmine, 100 g",
    categoryName: null,
    description: null,
    breadcrumb: trail("Loose jasmine, 100 g", "Mallige Flowers", null),
  },
});

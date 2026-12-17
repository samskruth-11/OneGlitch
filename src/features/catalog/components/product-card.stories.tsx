import { Plus } from "lucide-react";
import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Button } from "@/components/ui/button";
import { ProductCard } from "./product-card";

// Stand-in for the cart's AddToCart (Cart/AddToCart has its stories), so
// the card's stories don't depend on the cart store.
function AddButton({ name }: { name: string }) {
  return (
    <Button
      variant="floating"
      size="icon"
      aria-label={`Add ${name} to cart`}
      onClick={fn()}
    >
      <Plus aria-hidden />
    </Button>
  );
}

// Photos arrive in Step 20; until then cards show the name on a plain tile.
const meta = preview.meta({
  title: "Catalog/ProductCard",
  component: ProductCard,
  tags: ["autodocs"],
  args: {
    name: "Ladi pav",
    detail: "6 pieces",
    pricePaise: 4000,
    href: "#ladi-pav",
    imageSrc: null,
    inStock: true,
    action: <AddButton name="Ladi pav" />,
  },
});

// One card at the width it has in a phone's two-column grid.
const phoneCardWidth = (Story: () => React.ReactNode) => (
  <div className="w-44">{Story()}</div>
);

/** Tab reaches the link first, and the focus ring goes round the whole card. */
export const InStock = meta.story({
  decorators: [phoneCardWidth],
  play: async ({ canvas, canvasElement }) => {
    await userEvent.tab();
    await expect(canvas.getByRole("link", { name: "Ladi pav" })).toHaveFocus();
    const card = canvasElement.querySelector("[data-slot=product-card]")!;
    await expect(getComputedStyle(card).outlineStyle).toBe("solid");
    // Then the add button, after the name.
    await userEvent.tab();
    await expect(
      canvas.getByRole("button", { name: "Add Ladi pav to cart" }),
    ).toHaveFocus();
  },
});

/** No add button; a badge, a faded tile and quieter text. Still a link. */
export const SoldOut = meta.story({
  decorators: [phoneCardWidth],
  args: {
    name: "Plum cake",
    detail: "500 g",
    pricePaise: 32000,
    inStock: false,
  },
});

/** A long name wraps; the price stays on its own line. */
export const LongName = meta.story({
  decorators: [phoneCardWidth],
  args: {
    name: "Whole wheat brown bread, sliced",
    detail: "400 g",
    pricePaise: 5500,
    action: <AddButton name="Whole wheat brown bread, sliced" />,
  },
});

const products = [
  { name: "Ladi pav", detail: "6 pieces", pricePaise: 4000, inStock: true },
  {
    name: "Milk bread",
    detail: "400 g, sliced",
    pricePaise: 4500,
    inStock: true,
  },
  { name: "Plum cake", detail: "500 g", pricePaise: 32000, inStock: false },
  {
    name: "Nankhatai",
    detail: "250 g, cardamom",
    pricePaise: 12000,
    inStock: true,
  },
];

/** The grid: two columns on phones, four from 1024px. */
export const Grid = meta.story({
  decorators: [(Story) => <div className="w-full max-w-5xl">{Story()}</div>],
  parameters: { layout: "padded" },
  render: () => (
    <div className="grid grid-cols-2 gap-x-3.5 gap-y-5.5 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard
          key={p.name}
          {...p}
          href={`#${p.name}`}
          imageSrc={null}
          action={<AddButton name={p.name} />}
        />
      ))}
    </div>
  ),
});

import { Leaf } from "lucide-react";
import preview from "../../../.storybook/preview";
import { Badge } from "./badge";

const meta = preview.meta({
  title: "UI/Badge",
  component: Badge,
  tags: ["autodocs"],
  args: { children: "Fresh today" },
  argTypes: {
    variant: {
      control: "inline-radio",
      options: ["neutral", "outline", "brand", "brand-soft"],
    },
  },
});

/** Everyday labels: a category, a unit. */
export const Neutral = meta.story({});

export const Outline = meta.story({
  args: { variant: "outline", children: "500 g" },
});

/**
 * A count that needs attention, such as the number on the cart button. A
 * bare number gets its meaning as hidden text (`sr-only`), not `aria-label`:
 * some screen readers ignore a label on a plain `<span>`.
 */
export const Brand = meta.story({
  args: {
    variant: "brand",
    children: (
      <>
        3 <span className="sr-only">items in cart</span>
      </>
    ),
  },
});

/** A highlighted status. */
export const BrandSoft = meta.story({
  args: { variant: "brand-soft", children: "New" },
});

export const WithIcon = meta.story({
  args: {
    variant: "outline",
    children: (
      <>
        <Leaf aria-hidden />
        Veg
      </>
    ),
  },
});

/** Every variant side by side, to compare in both themes. */
export const AllVariants = meta.story({
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      <Badge {...args}>Fresh today</Badge>
      <Badge {...args} variant="outline">
        500 g
      </Badge>
      <Badge {...args} variant="brand">
        3 <span className="sr-only">items in cart</span>
      </Badge>
      <Badge {...args} variant="brand-soft">
        New
      </Badge>
    </div>
  ),
});

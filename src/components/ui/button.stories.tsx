import { Plus, ShoppingBag } from "lucide-react";
import { expect, fn } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "./button";

const meta = preview.meta({
  title: "UI/Button",
  component: Button,
  tags: ["autodocs"],
  args: { children: "Add to cart", onClick: fn() },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "primary",
        "secondary",
        "outline",
        "ghost",
        "destructive",
        "link",
      ],
    },
    size: {
      control: "inline-radio",
      options: ["md", "lg", "icon", "icon-sm"],
    },
  },
});

/** The main action on a screen: one per view. */
export const Primary = meta.story({});

export const Secondary = meta.story({ args: { variant: "secondary" } });

export const Outline = meta.story({ args: { variant: "outline" } });

/** Quiet actions inside a toolbar or list. */
export const Ghost = meta.story({ args: { variant: "ghost" } });

/** Removing something for good, such as clearing the cart. */
export const Destructive = meta.story({
  args: { variant: "destructive", children: "Clear cart" },
});

export const Link = meta.story({
  args: { variant: "link", children: "See all products" },
});

export const Large = meta.story({ args: { size: "lg", children: "Checkout" } });

export const WithIcon = meta.story({
  args: {
    children: (
      <>
        <Plus aria-hidden />
        Add
      </>
    ),
  },
});

/** Icon-only buttons need a label for screen readers. */
export const IconOnly = meta.story({
  args: {
    size: "icon",
    variant: "outline",
    "aria-label": "Cart",
    children: <ShoppingBag aria-hidden />,
  },
});

/**
 * `icon-sm`: a 36px circle for buttons over a photo. An invisible ring
 * keeps the thumb target at 44px, so taps just outside the circle count.
 */
export const IconSmall = meta.story({
  args: {
    size: "icon-sm",
    variant: "floating",
    "aria-label": "Add to cart",
    children: <Plus aria-hidden />,
  },
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Add to cart" });
    await expect(button.getBoundingClientRect().width).toBe(36);
    const ring = getComputedStyle(button, "::after");
    await expect(ring.position).toBe("absolute");
    await expect(ring.left).toBe("-4px");
  },
});

/** `sm`: a 40px pill for rows of chips; its invisible ring keeps a 44px target. */
export const Small = meta.story({
  args: { size: "sm", variant: "outline", children: "Breads" },
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Breads" });
    await expect(button.getBoundingClientRect().height).toBe(40);
    const ring = getComputedStyle(button, "::after");
    await expect(ring.position).toBe("absolute");
    await expect(ring.top).toBe("-2px");
    await expect(ring.bottom).toBe("-2px");
  },
});

export const Disabled = meta.story({ args: { disabled: true } });

/** `asChild`: a real link that looks like a button. */
export const AsLink = meta.story({
  args: {
    asChild: true,
    variant: "outline",
    children: <a href="#cart">View cart</a>,
  },
});

/** Every variant side by side, to compare in both themes. */
export const AllVariants = meta.story({
  render: (args) => (
    <div className="flex flex-wrap items-center gap-3">
      <Button {...args}>Primary</Button>
      <Button {...args} variant="secondary">
        Secondary
      </Button>
      <Button {...args} variant="outline">
        Outline
      </Button>
      <Button {...args} variant="ghost">
        Ghost
      </Button>
      <Button {...args} variant="destructive">
        Destructive
      </Button>
      <Button {...args} variant="link">
        Link
      </Button>
    </div>
  ),
});

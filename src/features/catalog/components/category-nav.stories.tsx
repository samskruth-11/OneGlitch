import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { CategoryNav } from "./category-nav";

const items = (current: string) =>
  [
    ["all", "All"],
    ["breads", "Breads"],
    ["cakes", "Cakes"],
    ["biscuits", "Biscuits"],
  ].map(([key, label]) => ({
    key: key as string,
    label: label as string,
    href: `#${key}`,
    current: key === current,
  }));

const meta = preview.meta({
  title: "Catalog/CategoryNav",
  component: CategoryNav,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { label: "Categories", items: items("all") },
});

/** On the shop's first page "All" is current. */
export const AllProducts = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("navigation", { name: "Categories" }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "All" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      canvas.getByRole("link", { name: "Cakes" }),
    ).not.toHaveAttribute("aria-current");
    // Button's `sm` size: 40px drawn (since 14 Dec 2026), 44px target.
    await expect(
      canvas.getByRole("link", { name: "Cakes" }).getBoundingClientRect()
        .height,
    ).toBe(40);
  },
});

/** On a category's page, that category is current. */
export const OneCategory = meta.story({
  args: { items: items("cakes") },
});

/** At phone width the row scrolls sideways rather than wrapping. */
export const Phone = meta.story({
  args: {
    items: [
      ...items("all"),
      {
        key: "festival",
        label: "Festival specials",
        href: "#f",
        current: false,
      },
      { key: "gifts", label: "Gift boxes", href: "#g", current: false },
    ],
  },
  decorators: [(Story) => <div className="w-80">{Story()}</div>],
});

import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Breadcrumb, BreadcrumbSkeleton } from "./breadcrumb";

const meta = preview.meta({
  title: "UI/Breadcrumb",
  component: Breadcrumb,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    label: "Breadcrumb",
    crumbs: [
      { label: "All shops", href: "#shops" },
      { label: "Kesari Oven", href: "#shop" },
    ],
    current: "Breads",
  },
});

/** A named landmark: links up the trail, then this page as plain text. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const nav = canvas.getByRole("navigation", { name: "Breadcrumb" });
    await expect(nav).toBeVisible();
    await expect(canvas.getAllByRole("link")).toHaveLength(2);
    const last = canvas.getAllByRole("listitem").at(-1)!;
    await expect(last).toHaveTextContent("Breads");
    await expect(last).toHaveAttribute("aria-current", "page");
  },
});

/** A shop's first page: one link, then the shop. */
export const TopLevel = meta.story({
  args: {
    crumbs: [{ label: "All shops", href: "#shops" }],
    current: "Kesari Oven",
  },
});

/**
 * On a 360px phone a long trail stays on one line: the names shorten with
 * "…", and the first link keeps its full width.
 */
export const LongOnAPhone = meta.story({
  args: {
    crumbs: [
      { label: "All shops", href: "#shops" },
      { label: "Sri Lakshmi Venkateshwara Sweets and Bakery", href: "#shop" },
      { label: "Festival sweets and gift boxes", href: "#category" },
    ],
    current: "Kaju katli, 500 g box with saffron",
  },
  decorators: [
    (Story) => (
      <div data-testid="phone" className="w-90 border-x px-4">
        {Story()}
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const phone = canvas.getByTestId("phone").getBoundingClientRect();
    const nav = canvas.getByRole("navigation", { name: "Breadcrumb" });
    // One line: no taller than a link's 44px.
    await expect(nav.getBoundingClientRect().height).toBeLessThanOrEqual(44);
    await expect(nav.getBoundingClientRect().right).toBeLessThanOrEqual(
      phone.right,
    );
    const first = canvas.getByRole("link", { name: "All shops" });
    const words = first.firstElementChild!;
    await expect(words.scrollWidth).toBeLessThanOrEqual(words.clientWidth);
  },
});

/** While the names load. */
export const Loading = meta.story({
  render: () => <BreadcrumbSkeleton />,
});

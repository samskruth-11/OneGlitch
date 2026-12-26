import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { ShopBreadcrumb } from "./shop-breadcrumb";
import { ShopIntro, ShopIntroSkeleton } from "./shop-intro";

const shop = { slug: "kesari-oven", name: "Kesari Oven" };

const meta = preview.meta({
  title: "Catalog/ShopIntro",
  component: ShopIntro,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { shop },
  decorators: [
    // ShopBreadcrumb reads its words ("All shops") and the language here.
    (Story) => (
      <NextIntlClientProvider locale="en" messages={{ Shop: messages.Shop }}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/** A shop's first page: the trail ends at the shop, whose name is the h1. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const nav = canvas.getByRole("navigation", { name: "Breadcrumb" });
    await expect(nav).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "All shops" }),
    ).toHaveAttribute("href", "/#shops");
    // The shop is the end of the trail here, so it isn't a link.
    await expect(
      canvas.queryByRole("link", { name: "Kesari Oven" }),
    ).toBeNull();
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Kesari Oven" }),
    ).toBeVisible();
  },
});

/** A page under the shop (here a category): the shop becomes a link back. */
export const PageUnderTheShop = meta.story({
  render: () => (
    <>
      <ShopBreadcrumb shop={shop} page="Breads" />
      <h1 className="font-display text-display-md">Breads</h1>
    </>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Kesari Oven" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
    const last = canvas.getAllByRole("listitem").at(-1)!;
    await expect(last).toHaveAttribute("aria-current", "page");
    await expect(last).toHaveTextContent("Breads");
  },
});

/** While the shop's name loads. */
export const Loading = meta.story({
  render: () => <ShopIntroSkeleton />,
});

import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { ProductList } from "./product-list";
import { bakeryItems } from "./product-fixtures";

const meta = preview.meta({
  title: "Admin/ProductList",
  component: ProductList,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    items: bakeryItems,
    editHref: (item) => `/admin/kesari-oven/products/${item.id}`,
    newHref: "/admin/kesari-oven/products/new",
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <div className="max-w-3xl">
          <Story />
        </div>
      </NextIntlClientProvider>
    ),
  ],
});

/** Keyboard: Tab moves row to row (the ring goes round the whole row). */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Ladi pav (6 pcs)" }),
    ).toHaveAttribute("href", "/admin/kesari-oven/products/ladi-pav-6");
    await expect(canvas.getByText("5 products, 1 sold out")).toBeVisible();
  },
});

/** Back from a save: the row is marked and "Saved …" is announced. */
export const JustSaved = meta.story({
  args: { savedSlug: "ladi-pav-6" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Saved “Ladi pav (6 pcs)”.",
    );
  },
});

export const LongNames = meta.story({
  args: {
    items: [
      {
        ...bakeryItems[1]!,
        name: "Black forest cake with fresh cream and cherries, eggless, 1 kg",
        categoryName: "Celebration cakes and pastries",
      },
      bakeryItems[2]!,
    ],
  },
});

/** A new shop: one way forward. */
export const Empty = meta.story({ args: { items: [] } });

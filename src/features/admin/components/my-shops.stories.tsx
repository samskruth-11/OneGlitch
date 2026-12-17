import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { MyShops } from "./my-shops";

const kesari = {
  id: "1",
  slug: "kesari-oven",
  name: "Kesari Oven",
  role: "owner" as const,
};

const meta = preview.meta({
  title: "Admin/MyShops",
  component: MyShops,
  tags: ["autodocs"],
  args: { shops: [kesari] },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

export const OneShop = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Orders" })).toHaveAttribute(
      "href",
      "/admin/kesari-oven/orders",
    );
  },
});

export const SeveralShops = meta.story({
  args: {
    shops: [
      kesari,
      { id: "2", slug: "tulasi-kirana", name: "Tulasi Kirana", role: "staff" },
      {
        id: "3",
        slug: "mallige-flowers",
        name: "Mallige Flowers",
        role: "owner",
      },
    ],
  },
});

/** Signed in, but not linked to a shop yet. */
export const NoShops = meta.story({ args: { shops: [] } });

import { NextIntlClientProvider } from "next-intl";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { CategoryNav } from "./category-nav";
import {
  SEARCH_CARDS,
  SEARCH_PRODUCTS,
  SEARCH_SHELVES,
} from "./search-fixtures";
import { ShopSearch, TYPING_PAUSE_MS } from "./shop-search";

const nav = (
  <CategoryNav
    label="Categories"
    className="mt-4"
    items={["All", "Breads", "Cakes", "Biscuits"].map((label, i) => ({
      key: label,
      label,
      href: `#${label}`,
      current: i === 0,
    }))}
  />
);

const meta = preview.meta({
  title: "Catalog/ShopSearch",
  component: ShopSearch,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    products: SEARCH_PRODUCTS,
    cards: SEARCH_CARDS,
    category: null,
    nav,
    children: SEARCH_SHELVES,
  },
  // The story's address is Storybook's own: keep the search out of it.
  beforeEach: () => {
    const real = window.history.replaceState;
    window.history.replaceState = () => {};
    return () => {
      window.history.replaceState = real;
    };
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/**
 * Typing filters the products on the same page: the shelves give way to
 * results at once, and after a pause the count is announced.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const field = canvas.getByRole("searchbox", { name: "Search this shop" });
    await expect(field.getBoundingClientRect().height).toBe(48);
    await userEvent.type(field, "pav");
    await expect(canvas.getByTestId("shelves")).not.toBeVisible();
    await expect(
      canvas.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Ladi pav", "Pav bhaji bun"]);
    await waitFor(
      () => expect(canvas.getByRole("status")).toHaveTextContent("2 products"),
      { timeout: TYPING_PAUSE_MS * 4 },
    );
    await expect(field).toHaveFocus();
  },
});

/** In stock only, from the Filters sheet: the sold-out milk bread goes. */
export const WithFilters = meta.story({
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("searchbox"), "bread");
    await userEvent.click(canvas.getByRole("button", { name: "Filters" }));
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "In stock only" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "No products match" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(
      canvas.getByRole("heading", { name: "No products match" }),
    ).toBeVisible();
  },
});

/** Nothing matches: one button clears it all and puts the cursor back. */
export const NoMatch = meta.story({
  play: async ({ canvas }) => {
    const field = canvas.getByRole("searchbox");
    await userEvent.type(field, "zzzz");
    await userEvent.click(
      canvas.getByRole("button", { name: "Clear search and filters" }),
    );
    await expect(canvas.getByTestId("shelves")).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(field).toHaveFocus();
  },
});

/** On a category page the field names the category and searches only it. */
export const CategoryPage = meta.story({
  args: { category: { slug: "breads", name: "Breads" } },
});

/** At phone width: the field takes the row, the Filters button its text. */
export const Phone = meta.story({
  globals: { viewport: { value: "mobile1" } },
  decorators: [(Story) => <div className="w-[358px]">{Story()}</div>],
});

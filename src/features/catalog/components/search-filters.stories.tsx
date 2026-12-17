import { useState } from "react";
import { NextIntlClientProvider } from "next-intl";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { SearchFilters } from "./search-filters";

const meta = preview.meta({
  title: "Catalog/SearchFilters",
  component: SearchFilters,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    available: false,
    sort: "shelf",
    resultCount: 12,
    onChange: () => {},
  },
  // Controlled, as in ShopSearch: the story keeps the values; the count
  // drops when "In stock only" is ticked, as the page's would.
  render: function Render(args) {
    const [values, setValues] = useState({
      available: args.available,
      sort: args.sort,
    });
    return (
      <SearchFilters
        {...args}
        {...values}
        resultCount={values.available ? 9 : args.resultCount}
        onChange={(change) => setValues((v) => ({ ...v, ...change }))}
      />
    );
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
 * Opens a sheet; choices apply at once and the count follows; Escape
 * closes it and focus returns to the button, which now says what's on.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Filters" });
    await expect(button.getBoundingClientRect().height).toBe(48);
    await userEvent.click(button);
    const sheet = await screen.findByRole("dialog", { name: "Filters" });
    await expect(sheet).toBeVisible();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "In stock only" }),
    );
    // The page behind a modal sheet is hidden from screen readers, so the
    // new count is said from inside the sheet.
    await expect(within(sheet).getByRole("status")).toHaveTextContent(
      "9 products",
    );
    // The Select's list opens over the sheet; Escape closes only the list.
    await userEvent.click(screen.getByRole("combobox", { name: "Sort" }));
    await userEvent.click(
      await screen.findByRole("option", { name: "Price: low to high" }),
    );
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await expect(
      screen.getByRole("combobox", { name: "Sort" }),
    ).toHaveTextContent("Price: low to high");
    await expect(
      screen.getByRole("button", { name: "Show 9 products" }),
    ).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(
      canvas.getByRole("button", { name: "Filters 2 filters on" }),
    ).toHaveFocus();
  },
});

/** Two filters on: the badge shows 2; "Clear filters" turns them off. */
export const FiltersOn = meta.story({
  args: { available: true, sort: "price-desc" },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Filters 2 filters on" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Clear filters" }),
    );
    await expect(
      screen.getByRole("combobox", { name: "Sort" }),
    ).toHaveTextContent("Shop order");
    await expect(
      screen.getByRole("checkbox", { name: "In stock only" }),
    ).not.toBeChecked();
    await expect(
      screen.getByRole("button", { name: "Show 12 products" }),
    ).toBeVisible();
  },
});

/** Nothing matches: the main button says so instead of "Show 0 products". */
export const NoMatch = meta.story({
  args: { resultCount: 0 },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Filters" }));
    await expect(
      await screen.findByRole("button", { name: "No products match" }),
    ).toBeVisible();
  },
});

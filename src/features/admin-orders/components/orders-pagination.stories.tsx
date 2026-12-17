import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { expect, fireEvent, fn, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { pageSearch } from "../order-pages";
import { OrdersPagination } from "./orders-pagination";

const href = (page: number) => `/admin/kesari-oven/orders${pageSearch(page)}`;

const meta = preview.meta({
  title: "Admin/OrdersPagination",
  component: OrdersPagination,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { page: 3, total: 10_003, href, onPage: fn() },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/** Page 3 of 1,001: the range, the neighbours, the first and last page. */
export const MiddlePage = meta.story({
  play: async ({ canvas, args }) => {
    const nav = canvas.getByRole("navigation", { name: "Pagination" });
    // A live region: a screen reader hears the new range on each page.
    await expect(within(nav).getByRole("status")).toHaveTextContent(
      "Showing 21–30 of 10,003",
    );
    await expect(canvas.getByRole("link", { name: "Page 3" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      canvas.getByRole("link", { name: "Previous" }),
    ).toHaveAttribute("href", "/admin/kesari-oven/orders?page=2");
    await expect(canvas.getByRole("link", { name: "Page 1" })).toHaveAttribute(
      "href",
      "/admin/kesari-oven/orders",
    );
    await expect(
      canvas.getByRole("link", { name: "Page 1,001" }),
    ).toBeInTheDocument();
    // The page already on screen: a click does nothing (no second history
    // entry for the same page).
    await userEvent.click(canvas.getByRole("link", { name: "Page 3" }));
    await expect(args.onPage).not.toHaveBeenCalled();
    // A plain click shows the page here, without leaving it.
    await userEvent.click(canvas.getByRole("link", { name: "Next" }));
    await expect(args.onPage).toHaveBeenCalledWith(4);
  },
});

/** Page 1: "Previous" is there but disabled, so nothing jumps. */
export const FirstPage = meta.story({
  args: { page: 1 },
  play: async ({ canvas }) => {
    const previous = canvas.getByRole("link", { name: "Previous" });
    await expect(previous).toHaveAttribute("aria-disabled", "true");
    await expect(previous).not.toHaveAttribute("href");
    await expect(canvas.getByRole("navigation")).toHaveTextContent(
      "Showing 1–10 of 10,003",
    );
  },
});

/** The last page is short: the range ends at the total. */
export const LastPage = meta.story({
  args: { page: 1001 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("navigation")).toHaveTextContent(
      "Showing 10,001–10,003 of 10,003",
    );
    await expect(canvas.getByRole("link", { name: "Next" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
});

/** Few orders: every page number, no gaps. */
export const FewPages = meta.story({
  args: { page: 2, total: 34 },
  play: async ({ canvas }) => {
    for (const page of [1, 2, 3, 4]) {
      await expect(
        canvas.getByRole("link", { name: `Page ${page}` }),
      ).toBeInTheDocument();
    }
  },
});

/** Ctrl-click opens the page in a new tab: left to the browser. */
export const ModifiedClick = meta.story({
  play: async ({ canvas, args }) => {
    const next = canvas.getByRole("link", { name: "Next" });
    // Stop the real navigation the browser would do.
    next.addEventListener("click", (e) => e.preventDefault(), { once: true });
    fireEvent.click(next, { ctrlKey: true });
    await expect(args.onPage).not.toHaveBeenCalled();
    // The same link without Ctrl is the board's.
    await userEvent.click(next);
    await expect(args.onPage).toHaveBeenCalledWith(4);
  },
});

/** Keyboard: Tab reaches each link; Enter on one shows that page. */
export const Keyboard = meta.story({
  render: function Render(args) {
    const [page, setPage] = useState(args.page);
    return <OrdersPagination {...args} page={page} onPage={setPage} />;
  },
  play: async ({ canvas }) => {
    await userEvent.tab(); // Previous
    await userEvent.tab(); // Page 1
    await expect(canvas.getByRole("link", { name: "Page 1" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("link", { name: "Page 1" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(canvas.getByRole("navigation")).toHaveTextContent(
      "Showing 1–10 of 10,003",
    );
  },
});

/**
 * Keyboard at the first page: Previous pressed on page 2 brings page 1, and
 * focus stays on Previous (now disabled), not lost to the document.
 */
export const KeyboardAtTheEnd = meta.story({
  args: { page: 2 },
  render: function Render(args) {
    const [page, setPage] = useState(args.page);
    return <OrdersPagination {...args} page={page} onPage={setPage} />;
  },
  play: async ({ canvas }) => {
    await userEvent.tab();
    const previous = canvas.getByRole("link", { name: "Previous" });
    await expect(previous).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("navigation")).toHaveTextContent(
      "Showing 1–10 of 10,003",
    );
    const disabled = canvas.getByRole("link", { name: "Previous" });
    await expect(disabled).toHaveFocus();
    await expect(disabled).toHaveAttribute("aria-disabled", "true");
    await expect(disabled).not.toHaveAttribute("href");
    // Pressing it again does nothing.
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("navigation")).toHaveTextContent(
      "Showing 1–10 of 10,003",
    );
  },
});

/**
 * On a phone the numbers give way to "Page 3 of 1,001" (the test browser
 * doesn't take Storybook's viewport, so the check is that it's there).
 */
export const Phone = meta.story({
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Page 3 of 1,001")).toBeInTheDocument();
  },
});

import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { expect, fireEvent, fn, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { type BoardCursor, cursorKey, cursorSearch } from "../board-cursor";
import {
  OrdersPagination,
  type OrdersPaginationProps,
} from "./orders-pagination";

const href = (to: BoardCursor | null) =>
  `/admin/kesari-oven/orders${cursorSearch(to)}`;

// Cursors for a board of 10,003 paid orders (made up, but well formed).
const cursor = (dir: BoardCursor["dir"], n: number): BoardCursor => ({
  dir,
  paidAt: `2026-12-24T10:${String(n).padStart(2, "0")}:00+00:00`,
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
});
const toPage2 = cursor("before", 10);
const toPage4 = cursor("before", 30);
const backToPage2 = cursor("after", 21);

/** Page 1, 2 and 3 of the board, as the board passes them. */
function pageProps(to: BoardCursor | null): Partial<OrdersPaginationProps> {
  switch (cursorKey(to)) {
    case cursorKey(null):
      return {
        range: { first: 1, last: 10 },
        newer: null,
        older: { to: toPage2 },
      };
    case cursorKey(toPage2):
      return {
        range: { first: 11, last: 20 },
        newer: { to: null },
        older: { to: cursor("before", 20) },
      };
    default:
      return {
        range: { first: 21, last: 30 },
        newer: { to: backToPage2 },
        older: { to: toPage4 },
      };
  }
}

const meta = preview.meta({
  title: "Admin/OrdersPagination",
  component: OrdersPagination,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    range: { first: 21, last: 30 },
    total: 10_003,
    newer: { to: backToPage2 },
    older: { to: toPage4 },
    href,
    onPage: fn(),
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/** Page 3: the range, Newest, Previous and Next, each a real link. */
export const MiddlePage = meta.story({
  play: async ({ canvas, args }) => {
    const nav = canvas.getByRole("navigation", { name: "Pagination" });
    // A live region: a screen reader hears the new range on each page.
    await expect(within(nav).getByRole("status")).toHaveTextContent(
      "Showing 21–30 of 10,003",
    );
    await expect(canvas.getByRole("link", { name: "Newest" })).toHaveAttribute(
      "href",
      "/admin/kesari-oven/orders",
    );
    await expect(
      canvas.getByRole("link", { name: "Previous" }),
    ).toHaveAttribute(
      "href",
      `/admin/kesari-oven/orders${cursorSearch(backToPage2)}`,
    );
    // A plain click shows the page here, without leaving it.
    await userEvent.click(canvas.getByRole("link", { name: "Next" }));
    await expect(args.onPage).toHaveBeenCalledWith(toPage4);
  },
});

/** Page 1: Previous is there but disabled, so nothing jumps; no Newest. */
export const FirstPage = meta.story({
  args: pageProps(null),
  play: async ({ canvas }) => {
    const previous = canvas.getByRole("link", { name: "Previous" });
    await expect(previous).toHaveAttribute("aria-disabled", "true");
    await expect(previous).not.toHaveAttribute("href");
    await expect(canvas.queryByRole("link", { name: "Newest" })).toBeNull();
    await expect(canvas.getByRole("navigation")).toHaveTextContent(
      "Showing 1–10 of 10,003",
    );
  },
});

/** Page 2: Previous is page 1 itself, so Newest would say the same. */
export const SecondPage = meta.story({
  args: pageProps(toPage2),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Previous" }),
    ).toHaveAttribute("href", "/admin/kesari-oven/orders");
    await expect(canvas.queryByRole("link", { name: "Newest" })).toBeNull();
  },
});

/** The oldest orders: a short page, the range ends at the total. */
export const LastPage = meta.story({
  args: {
    range: { first: 10_001, last: 10_003 },
    newer: { to: cursor("after", 1) },
    older: null,
  },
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
    await expect(args.onPage).toHaveBeenCalledWith(toPage4);
  },
});

/** The pagination with its page in state, as the board holds it. */
function Paged(args: OrdersPaginationProps & { start: BoardCursor | null }) {
  const [to, setTo] = useState(args.start);
  return <OrdersPagination {...args} {...pageProps(to)} onPage={setTo} />;
}

/** Keyboard: Tab reaches each link; Enter on Newest shows page 1. */
export const Keyboard = meta.story({
  render: (args) => <Paged {...args} start={cursor("before", 20)} />,
  play: async ({ canvas }) => {
    await userEvent.tab(); // Newest
    await expect(canvas.getByRole("link", { name: "Newest" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("navigation")).toHaveTextContent(
      "Showing 1–10 of 10,003",
    );
  },
});

/**
 * Keyboard at the newest end: Previous pressed on page 2 brings page 1, and
 * focus stays on Previous (now disabled), not lost to the document.
 */
export const KeyboardAtTheEnd = meta.story({
  render: (args) => <Paged {...args} start={toPage2} />,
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

/** On a phone the three links and the range still fit, wrapping if need be. */
export const Phone = meta.story({
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Newest" })).toBeVisible();
    await expect(canvas.getByText("Showing 21–30 of 10,003")).toBeVisible();
  },
});
